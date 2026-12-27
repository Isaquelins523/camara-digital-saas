import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import {
  computeReviewDeadline,
  evaluateAgendaDeliveryAdvance,
  getChamberRegimentConfig,
} from "@/lib/legislative/regiment-helpers";
import { resolveOrderedDispatchCommittees } from "@/lib/legislative/service";

const dispatchSchema = z.object({
  committeeCodes: z.array(z.string().trim().min(1)).optional(),
  committeeIds: z.array(z.string().trim().min(1)).optional(),
  rapporteurByCommitteeId: z.record(z.string(), z.string()).optional(),
  notes: z.string().trim().max(1000).optional(),
  sessionIdFor24hDelivery: z.string().trim().min(1).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:dispatch");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = dispatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados de despacho inválidos." },
      { status: 400 }
    );
  }

  const proposition = await prisma.proposition.findFirst({
    where: { id, chamberId: ctx.chamberId },
    include: { committeeReviews: true },
  });

  if (!proposition) {
    return NextResponse.json({ error: "Proposição não encontrada nesta Câmara." }, { status: 404 });
  }

  if (
    ["ARCHIVED_UNCONSTITUTIONAL", "WITHDRAWN", "SANCTIONED", "PROMULGATED"].includes(
      proposition.status
    )
  ) {
    return NextResponse.json(
      { error: "Proposição encerrada/arquivada não pode ser despachada." },
      { status: 409 }
    );
  }

  const now = new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);

  let deliveryCheck: {
    sessionId: string;
    onTime: boolean;
    hoursBeforeSession: number;
  } | null = null;

  if (parsed.data.sessionIdFor24hDelivery) {
    const targetSession = await prisma.legislativeSession.findFirst({
      where: { id: parsed.data.sessionIdFor24hDelivery, chamberId: ctx.chamberId },
      select: { id: true, scheduledAt: true, agendaDeliveredAt: true },
    });
    if (!targetSession) {
      return NextResponse.json(
        { error: "Sessão informada para entrega digital não pertence a esta Câmara." },
        { status: 404 }
      );
    }
    const deliveredAt = targetSession.agendaDeliveredAt ?? now;
    const check = evaluateAgendaDeliveryAdvance({
      deliveredAt,
      scheduledAt: targetSession.scheduledAt,
      agendaDeliveryAdvanceHours: config.agendaDeliveryAdvanceHours,
    });
    deliveryCheck = { sessionId: targetSession.id, ...check };
    if (!targetSession.agendaDeliveredAt) {
      await prisma.legislativeSession.update({
        where: { id: targetSession.id },
        data: { agendaDeliveredAt: now },
      });
    }
  }

  const hasExplicitCommittees =
    (parsed.data.committeeCodes?.length ?? 0) > 0 ||
    (parsed.data.committeeIds?.length ?? 0) > 0;

  if (!proposition.requiresCommitteeOpinion && !hasExplicitCommittees) {
    const updated = await prisma.$transaction(async (tx) => {
      const prop = await tx.proposition.update({
        where: { id: proposition.id },
        data: {
          status: "READY_FOR_AGENDA",
          dispatchedAt: proposition.dispatchedAt ?? now,
        },
      });
      await tx.propositionMovement.create({
        data: {
          chamberId: ctx.chamberId,
          propositionId: proposition.id,
          fromStatus: proposition.status,
          toStatus: "READY_FOR_AGENDA",
          stage: "Despacho do Presidente (Dispensa de Comissão — RI Art. 99–100)",
          description:
            parsed.data.notes ||
            "Matéria dispensada de parecer de comissão; liberada diretamente para a Ordem do Dia.",
          actorUserId: ctx.session.userId,
        },
      });
      await markPntpCriteriaUpdated({
        chamberId: ctx.chamberId,
        codes: ["20.3"],
        updatedAt: now,
        tx,
      });
      return prop;
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "PROPOSITION_DISPATCHED_DIRECT",
      entityType: "Proposition",
      entityId: proposition.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      context: { deliveryCheck },
    });

    return NextResponse.json({
      proposition: updated,
      reviews: [],
      deliveryCheck,
    });
  }

  const orderedCommittees = await resolveOrderedDispatchCommittees({
    chamberId: ctx.chamberId,
    propositionType: proposition.type,
    summary: proposition.summary,
    requestedCommitteeCodes: parsed.data.committeeCodes,
    requestedCommitteeIds: parsed.data.committeeIds,
  });

  if (orderedCommittees.length === 0) {
    return NextResponse.json(
      { error: "Nenhuma comissão ativa encontrada nesta Câmara para despacho." },
      { status: 400 }
    );
  }

  const deadlineAt = computeReviewDeadline({
    config,
    regime: proposition.regime,
    propositionType: proposition.type,
    summary: proposition.summary,
    fromDate: now,
  });

  const existingByCommitteeId = new Set(
    proposition.committeeReviews.map((r) => r.committeeId)
  );

  const result = await prisma.$transaction(async (tx) => {
    const createdReviews = [];
    for (const committee of orderedCommittees) {
      if (existingByCommitteeId.has(committee.id)) continue;

      const requestedRapporteurId = parsed.data.rapporteurByCommitteeId?.[committee.id];
      const defaultRapporteur =
        committee.members.find((m) => m.role === "RAPPORTEUR") ?? committee.members[0];

      const validRapporteurId =
        requestedRapporteurId &&
        committee.members.some((m) => m.councilorId === requestedRapporteurId)
          ? requestedRapporteurId
          : defaultRapporteur?.councilorId ?? null;

      const review = await tx.committeeReview.create({
        data: {
          chamberId: ctx.chamberId,
          propositionId: proposition.id,
          committeeId: committee.id,
          rapporteurId: validRapporteurId,
          assignedAt: now,
          deadlineAt,
          status: "IN_ANALYSIS",
        },
        include: {
          committee: {
            select: { id: true, code: true, name: true, isMandatoryFirst: true, orderIndex: true },
          },
          rapporteur: { select: { id: true, parliamentaryName: true } },
        },
      });
      createdReviews.push(review);
    }

    const prop = await tx.proposition.update({
      where: { id: proposition.id },
      data: {
        status: "IN_COMMITTEES",
        dispatchedAt: proposition.dispatchedAt ?? now,
      },
    });

    const committeeCodesLabel = orderedCommittees.map((c) => c.code).join(" → ");
    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: proposition.id,
        fromStatus: proposition.status,
        toStatus: "IN_COMMITTEES",
        stage: "Despacho do Presidente às Comissões",
        description: `Despachado em ordem regimental para: ${committeeCodesLabel} (prazo até ${deadlineAt.toISOString().slice(0, 10)}). ${parsed.data.notes ?? ""}`.trim(),
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3", "20.5"],
      updatedAt: now,
      tx,
    });

    const allReviews = await tx.committeeReview.findMany({
      where: { propositionId: proposition.id, chamberId: ctx.chamberId },
      orderBy: { committee: { orderIndex: "asc" } },
      include: {
        committee: {
          select: { id: true, code: true, name: true, isMandatoryFirst: true, orderIndex: true },
        },
        rapporteur: { select: { id: true, parliamentaryName: true } },
      },
    });

    return { prop, createdReviews, allReviews };
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "PROPOSITION_DISPATCHED",
    entityType: "Proposition",
    entityId: proposition.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      orderedCommittees: orderedCommittees.map((c) => c.code),
      deadlineAt: deadlineAt.toISOString(),
      deliveryCheck,
    },
  });

  return NextResponse.json({
    proposition: result.prop,
    reviews: result.allReviews,
    createdCount: result.createdReviews.length,
    deadlineAt,
    deliveryCheck,
  });
}

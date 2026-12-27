import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AgendaDiscussionType, QuorumType } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { publishPlenaryEvent } from "@/lib/plenary-realtime";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { evaluateAgendaLock } from "@/lib/regiment";
import { extractClientIp } from "@/lib/tenant";
import {
  daysBetween,
  getChamberRegimentConfig,
} from "@/lib/legislative/regiment-helpers";

const MS_PER_HOUR = 60 * 60 * 1000;

const addAgendaItemSchema = z.object({
  propositionId: z.string().min(1),
  amendmentId: z.string().min(1).nullable().optional(),
  turnNumber: z.number().int().min(1).max(2).optional(),
  discussionType: z.nativeEnum(AgendaDiscussionType).optional(),
  quorumType: z.nativeEnum(QuorumType).optional(),
  notes: z.string().trim().max(1000).optional(),
  bypassAgendaLock: z.boolean().optional(),
  overrideReason: z.string().trim().max(1000).optional(),
  overrideLegalBasis: z
    .enum(["DISPENSATION_ART_55_56", "URGENCY_SPECIAL_ART_118"])
    .optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:agenda_manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id: sessionId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = addAgendaItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para item de pauta." },
      { status: 400 }
    );
  }

  const data = parsed.data;

  const [session, proposition, config] = await Promise.all([
    prisma.legislativeSession.findFirst({
      where: { id: sessionId, chamberId: ctx.chamberId },
      include: { agendaItems: { orderBy: { orderIndex: "asc" } } },
    }),
    prisma.proposition.findFirst({
      where: { id: data.propositionId, chamberId: ctx.chamberId },
      include: {
        committeeReviews: {
          include: {
            committee: {
              select: { id: true, code: true, isMandatoryFirst: true },
            },
          },
        },
        agendaItems: {
          orderBy: { turnNumber: "asc" },
          include: {
            session: { select: { id: true, scheduledAt: true } },
          },
        },
      },
    }),
    getChamberRegimentConfig(ctx.chamberId),
  ]);

  if (!session) {
    return NextResponse.json({ error: "Sessão não encontrada nesta Câmara." }, { status: 404 });
  }
  if (session.status === "CLOSED") {
    return NextResponse.json(
      { error: "Não é possível incluir itens na pauta de uma sessão encerrada." },
      { status: 409 }
    );
  }
  if (!proposition) {
    return NextResponse.json({ error: "Proposição não encontrada nesta Câmara." }, { status: 404 });
  }

  if (data.amendmentId) {
    const amendment = await prisma.amendment.findFirst({
      where: {
        id: data.amendmentId,
        propositionId: proposition.id,
        chamberId: ctx.chamberId,
      },
    });
    if (!amendment) {
      return NextResponse.json(
        { error: "Emenda não encontrada para esta proposição/Câmara." },
        { status: 404 }
      );
    }
  }

  // 1. Regra de antecedência de protocolo (48h — RI Art. 102)
  const hoursSinceProtocol =
    (session.scheduledAt.getTime() - proposition.protocolledAt.getTime()) / MS_PER_HOUR;
  if (
    proposition.regime === "ORDINARY" &&
    proposition.requiresCommitteeOpinion &&
    hoursSinceProtocol < config.protocolAdvanceHours &&
    !data.bypassAgendaLock
  ) {
    return NextResponse.json(
      {
        error: `Proposição protocolada com apenas ${Math.max(
          0,
          Math.round(hoursSinceProtocol)
        )}h de antecedência para esta sessão (mínimo regimental de ${
          config.protocolAdvanceHours
        }h — RI Art. 102), salvo urgência ou dispensa auditada.`,
      },
      { status: 409 }
    );
  }

  // 2. Regra de 2 turnos e interstício de Emenda à LOM (RI Art. 144 §1º / LOM)
  const turnNumber =
    data.turnNumber ??
    (proposition.requiredTurns >= 2 &&
    (proposition.completedTurns >= 1 || proposition.status === "APPROVED_FIRST_TURN")
      ? 2
      : 1);

  if (proposition.requiredTurns >= 2 && turnNumber === 2) {
    const sameSessionTurn1 = session.agendaItems.some(
      (item) => item.propositionId === proposition.id && item.turnNumber === 1 && !item.amendmentId
    );
    if (sameSessionTurn1) {
      return NextResponse.json(
        {
          error:
            "Proposições sujeitas a duas discussões não podem ter o 1º e 2º turnos incluídos na mesma sessão (RI Art. 144 §1º).",
        },
        { status: 409 }
      );
    }

    const firstTurnApprovedItem = proposition.agendaItems.find(
      (item) =>
        item.turnNumber === 1 &&
        !item.amendmentId &&
        (item.result === "APPROVED" || item.votingStatus === "PROCLAIMED")
    );

    if (
      proposition.completedTurns < 1 &&
      proposition.status !== "APPROVED_FIRST_TURN" &&
      !firstTurnApprovedItem
    ) {
      return NextResponse.json(
        {
          error:
            "O 2º turno somente pode ser pautado após aprovação em 1º turno em sessão anterior (RI Art. 144 §1º).",
        },
        { status: 409 }
      );
    }

    if (proposition.type === "EMENDA_LOM") {
      const turn1RefDate =
        firstTurnApprovedItem?.proclaimedAt ??
        firstTurnApprovedItem?.session.scheduledAt ??
        proposition.approvedAt;

      if (turn1RefDate) {
        const elapsedDays = daysBetween(turn1RefDate, session.scheduledAt);
        if (elapsedDays < config.lomAmendmentIntersticeDays) {
          return NextResponse.json(
            {
              error: `Emenda à Lei Orgânica exige interstício mínimo de ${config.lomAmendmentIntersticeDays} dias entre o 1º e 2º turnos (decorridos ${Math.floor(
                elapsedDays
              )} dias).`,
            },
            { status: 409 }
          );
        }
      }
    }
  }

  if (proposition.type === "EMENDA_LOM" && data.quorumType && data.quorumType !== "TWO_THIRDS") {
    return NextResponse.json(
      { error: "Emenda à Lei Orgânica exige obrigatoriamente quórum de 2/3 (TWO_THIRDS)." },
      { status: 400 }
    );
  }

  // 3. Trava Regimental de Pauta (RI Art. 111 §2º)
  const lockEvaluation = evaluateAgendaLock({
    requiresCommitteeOpinion: proposition.requiresCommitteeOpinion,
    agendaLockBypassed: proposition.agendaLockBypassed,
    propositionType: proposition.type,
    reviews: proposition.committeeReviews.map((r) => ({
      committeeCode: r.committee.code,
      isMandatoryFirst: r.committee.isMandatoryFirst,
      status: r.status,
      opinionResult: r.opinionResult,
    })),
  });

  if (lockEvaluation.archivedUnconstitutional) {
    return NextResponse.json(
      {
        error: lockEvaluation.reason,
        archivedUnconstitutional: true,
      },
      { status: 409 }
    );
  }

  let bypassAuditId: string | null = null;
  if (!lockEvaluation.allowed) {
    if (!data.bypassAgendaLock) {
      return NextResponse.json(
        {
          error: lockEvaluation.reason,
          pendingCommittees: lockEvaluation.pendingCommittees,
          requiresPresidentialOverride: true,
        },
        { status: 409 }
      );
    }

    if (!hasPermission(ctx.session.role, "legislative:agenda_lock_override")) {
      return NextResponse.json(
        {
          error:
            "Somente o Presidente da Câmara pode autorizar dispensa ou urgência especial para destravar a pauta.",
        },
        { status: 403 }
      );
    }

    if (!data.overrideReason || data.overrideReason.trim().length < 5 || !data.overrideLegalBasis) {
      return NextResponse.json(
        {
          error:
            "O destravamento excepcional de pauta exige justificativa (overrideReason) e base legal (DISPENSATION_ART_55_56 ou URGENCY_SPECIAL_ART_118).",
        },
        { status: 400 }
      );
    }

    const overrideAudit = await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "AGENDA_LOCK_OVERRIDDEN",
      entityType: "Proposition",
      entityId: proposition.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      context: {
        sessionId: session.id,
        legalBasis: data.overrideLegalBasis,
        pendingCommittees: lockEvaluation.pendingCommittees,
      },
      payload: {
        reason: data.overrideReason.trim(),
      },
    });

    bypassAuditId = overrideAudit.id;
  }

  const effectiveQuorum: QuorumType =
    proposition.type === "EMENDA_LOM"
      ? "TWO_THIRDS"
      : data.quorumType ?? proposition.quorumType;

  const effectiveDiscussionType: AgendaDiscussionType =
    data.discussionType ??
    (proposition.type === "VETO"
      ? "VETO_APPRECIATION"
      : proposition.requiredTurns === 1
      ? "SINGLE_DISCUSSION"
      : turnNumber === 2
      ? "SECOND_DISCUSSION"
      : "FIRST_DISCUSSION");

  const nextOrderIndex =
    session.agendaItems.reduce((max, item) => Math.max(max, item.orderIndex), 0) + 1;

  const now = new Date();

  const agendaItem = await prisma.$transaction(async (tx) => {
    if (bypassAuditId) {
      await tx.proposition.update({
        where: { id: proposition.id },
        data: {
          agendaLockBypassed: true,
          agendaLockBypassReason: `${data.overrideLegalBasis}: ${data.overrideReason!.trim()}`,
          agendaLockBypassAuditId: bypassAuditId,
          status: "IN_AGENDA",
        },
      });

      if (data.overrideLegalBasis === "DISPENSATION_ART_55_56") {
        await tx.committeeReview.updateMany({
          where: {
            chamberId: ctx.chamberId,
            propositionId: proposition.id,
            status: { notIn: ["CONCLUDED", "DISPENSED_BY_PLENARY"] },
          },
          data: { status: "DISPENSED_BY_PLENARY" },
        });
      }
    } else {
      await tx.proposition.update({
        where: { id: proposition.id },
        data: { status: "IN_AGENDA" },
      });
    }

    const createdItem = await tx.sessionAgendaItem.create({
      data: {
        chamberId: ctx.chamberId,
        sessionId: session.id,
        propositionId: proposition.id,
        amendmentId: data.amendmentId ?? null,
        orderIndex: nextOrderIndex,
        turnNumber,
        discussionType: effectiveDiscussionType,
        quorumType: effectiveQuorum,
        votingStatus: "PENDING",
        notes: data.notes ?? null,
      },
      include: {
        proposition: {
          select: {
            id: true,
            protocolNumber: true,
            number: true,
            year: true,
            type: true,
            summary: true,
            status: true,
          },
        },
        amendment: {
          select: { id: true, number: true, type: true, summary: true },
        },
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: proposition.id,
        fromStatus: proposition.status,
        toStatus: "IN_AGENDA",
        stage: bypassAuditId
          ? `Inclusão em Pauta com Destravamento Auditado (${data.overrideLegalBasis})`
          : `Inclusão na Ordem do Dia (Sessão nº ${session.number}/${session.year})`,
        description: bypassAuditId
          ? `Incluída no ${turnNumber}º turno da Sessão nº ${session.number} mediante dispensa auditada (${data.overrideLegalBasis}): ${data.overrideReason}.`
          : `Incluída como item ${nextOrderIndex} (${turnNumber}º turno) na Ordem do Dia da Sessão nº ${session.number}/${session.year}.`,
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3", "20.4"],
      updatedAt: now,
      tx,
    });

    return createdItem;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "SESSION_AGENDA_ITEM_ADDED",
    entityType: "SessionAgendaItem",
    entityId: agendaItem.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      sessionId: session.id,
      propositionId: proposition.id,
      amendmentId: data.amendmentId ?? null,
      turnNumber,
      quorumType: effectiveQuorum,
      bypassed: Boolean(bypassAuditId),
    },
  });

  publishPlenaryEvent({
    type: "AGENDA_UPDATED",
    chamberId: ctx.chamberId,
    sessionId: session.id,
    payload: {
      agendaItemId: agendaItem.id,
      propositionId: proposition.id,
    },
  });

  return NextResponse.json({ agendaItem }, { status: 201 });
}

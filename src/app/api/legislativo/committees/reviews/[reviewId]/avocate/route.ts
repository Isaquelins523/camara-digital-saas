import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CommitteeOpinionResult } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

const MS_PER_HOUR = 60 * 60 * 1000;

const avocateSchema = z.object({
  newRapporteurId: z.string().min(1).optional(),
  concludeWithOpinion: z.nativeEnum(CommitteeOpinionResult).optional(),
  opinionText: z.string().trim().max(4000).optional(),
  reason: z.string().trim().min(5, "Informe o motivo da avocação.").max(1000),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ reviewId: string }> }
) {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { reviewId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = avocateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para avocação." },
      { status: 400 }
    );
  }

  const review = await prisma.committeeReview.findFirst({
    where: { id: reviewId, chamberId: ctx.chamberId },
    include: {
      committee: {
        include: {
          members: { where: { isActive: true } },
        },
      },
      proposition: true,
    },
  });

  if (!review) {
    return NextResponse.json(
      { error: "Parecer de comissão não encontrado nesta Câmara." },
      { status: 404 }
    );
  }

  const isChamberPresidentOrSuper = hasPermission(
    ctx.session.role,
    "legislative:committee_avocate"
  );
  const isCommitteePresident = Boolean(
    ctx.session.councilorId &&
      review.committee.members.some(
        (m) => m.councilorId === ctx.session.councilorId && m.role === "PRESIDENT"
      )
  );

  if (!isChamberPresidentOrSuper && !isCommitteePresident) {
    return NextResponse.json(
      {
        error:
          "Somente o Presidente da Comissão ou o Presidente da Câmara pode avocar a relatoria (RI Art. 51 VII).",
      },
      { status: 403 }
    );
  }

  if (review.status === "CONCLUDED" || review.status === "DISPENSED_BY_PLENARY") {
    return NextResponse.json(
      { error: "Parecer já concluído ou dispensado não pode ser avocado." },
      { status: 409 }
    );
  }

  const now = new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);
  const elapsedHours = (now.getTime() - review.assignedAt.getTime()) / MS_PER_HOUR;
  const isOverdue = now.getTime() > review.deadlineAt.getTime();

  if (elapsedHours < config.committeeAvocationHours && !isOverdue) {
    return NextResponse.json(
      {
        error: `Avocação permitida apenas após ${config.committeeAvocationHours}h de atraso/tramitação (decorridas ${Math.round(
          elapsedHours
        )}h) ou prazo vencido (RI Art. 51 VII).`,
      },
      { status: 409 }
    );
  }

  if (parsed.data.newRapporteurId) {
    const validMember = review.committee.members.some(
      (m) => m.councilorId === parsed.data.newRapporteurId
    );
    if (!validMember) {
      return NextResponse.json(
        { error: "Novo relator deve ser membro ativo da comissão." },
        { status: 400 }
      );
    }
  }

  const finalStatus = parsed.data.concludeWithOpinion ? "CONCLUDED" : "AVOCATED";

  const updated = await prisma.$transaction(async (tx) => {
    const rev = await tx.committeeReview.update({
      where: { id: review.id },
      data: {
        status: finalStatus,
        avocatedAt: now,
        avocatedById: ctx.session.councilorId ?? null,
        rapporteurId: parsed.data.newRapporteurId ?? ctx.session.councilorId ?? review.rapporteurId,
        opinionResult: parsed.data.concludeWithOpinion ?? review.opinionResult,
        opinionText:
          parsed.data.opinionText?.trim() ||
          `Avocado pela Presidência (RI Art. 51 VII): ${parsed.data.reason}`,
        concludedAt: parsed.data.concludeWithOpinion ? now : review.concludedAt,
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: review.propositionId,
        fromStatus: review.proposition.status,
        toStatus: review.proposition.status,
        stage: `Avocação na ${review.committee.code} (RI Art. 51 VII)`,
        description: `Matéria avocada após ${Math.round(elapsedHours)}h. Motivo: ${parsed.data.reason}`,
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.5"],
      updatedAt: now,
      tx,
    });

    return rev;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "COMMITTEE_REVIEW_AVOCATED",
    entityType: "CommitteeReview",
    entityId: review.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      committeeCode: review.committee.code,
      propositionId: review.propositionId,
      elapsedHours: Math.round(elapsedHours * 100) / 100,
      avocationThresholdHours: config.committeeAvocationHours,
      reason: parsed.data.reason,
      newStatus: finalStatus,
    },
  });

  return NextResponse.json({ review: updated });
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import {
  addBusinessDays,
  getChamberRegimentConfig,
} from "@/lib/legislative/regiment-helpers";

const autographSchema = z.object({
  autographNumber: z.string().trim().min(3).max(60).optional(),
  sentAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:agenda_manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = autographSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados de autógrafo inválidos." },
      { status: 400 }
    );
  }

  const proposition = await prisma.proposition.findFirst({
    where: { id, chamberId: ctx.chamberId },
  });

  if (!proposition) {
    return NextResponse.json({ error: "Proposição não encontrada nesta Câmara." }, { status: 404 });
  }

  if (proposition.status !== "APPROVED") {
    return NextResponse.json(
      {
        error:
          "Somente proposições com aprovação definitiva (status APPROVED) podem receber Autógrafo ao Prefeito.",
      },
      { status: 409 }
    );
  }

  const sentAt = parsed.data.sentAt ? new Date(parsed.data.sentAt) : new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);
  const year = sentAt.getUTCFullYear();

  const existingCount = await prisma.proposition.count({
    where: {
      chamberId: ctx.chamberId,
      autographNumber: { not: null },
      year,
    },
  });

  const autographNumber =
    parsed.data.autographNumber ||
    `AUT-${year}-${String(existingCount + 1).padStart(4, "0")}`;

  const autographDeadlineAt = proposition.approvedAt
    ? addBusinessDays(proposition.approvedAt, config.autographDeadlineBusinessDays)
    : null;
  const withinAutographDeadline = autographDeadlineAt
    ? sentAt.getTime() <= autographDeadlineAt.getTime()
    : true;

  const sanctionDeadlineAt = addBusinessDays(
    sentAt,
    config.sanctionVetoDeadlineBusinessDays
  );

  const updated = await prisma.$transaction(async (tx) => {
    const prop = await tx.proposition.update({
      where: { id: proposition.id },
      data: {
        autographNumber,
        autographSentAt: sentAt,
        sanctionDeadlineAt,
        status: "SENT_FOR_SANCTION",
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: proposition.id,
        fromStatus: proposition.status,
        toStatus: "SENT_FOR_SANCTION",
        stage: "Expedição de Autógrafo ao Executivo",
        description: `Autógrafo ${autographNumber} expedido ao Prefeito (prazo de sanção/veto de ${config.sanctionVetoDeadlineBusinessDays} dias úteis até ${sanctionDeadlineAt.toISOString().slice(0, 10)}).${
          withinAutographDeadline
            ? ""
            : " [Alerta: expedido após o prazo de 10 dias úteis da aprovação — LOM Art. 58]"
        }`,
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3"],
      updatedAt: sentAt,
      tx,
    });

    return prop;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "PROPOSITION_AUTOGRAPH_SENT",
    entityType: "Proposition",
    entityId: proposition.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      autographNumber,
      withinAutographDeadline,
      autographDeadlineBusinessDays: config.autographDeadlineBusinessDays,
      sanctionVetoDeadlineBusinessDays: config.sanctionVetoDeadlineBusinessDays,
      sanctionDeadlineAt: sanctionDeadlineAt.toISOString(),
    },
  });

  return NextResponse.json({
    proposition: updated,
    withinAutographDeadline,
    autographDeadlineAt,
    sanctionDeadlineAt,
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated, scanAndEscalateAlerts } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";
import { mapPropositionToLegislativeActType } from "@/lib/legislative/service";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

const sanctionVetoSchema = z.object({
  outcome: z.enum([
    "SANCTIONED",
    "TACIT_SANCTION",
    "PROMULGATED",
    "VETOED_PARTIAL",
    "VETOED_TOTAL",
    "VETO_UPHELD",
    "VETO_OVERTURNED",
    "PUBLISH_GAZETTE",
  ]),
  lawNumber: z.string().trim().min(1).max(80).optional(),
  actTitle: z.string().trim().min(3).max(240).optional(),
  vetoReason: z.string().trim().max(4000).optional(),
  vetoCommunicatedAt: z.string().datetime().optional(),
  publishedAt: z.string().datetime().optional(),
  documentUrl: z.string().trim().url().nullable().optional(),
  occurredAt: z.string().datetime().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:agenda_manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = sanctionVetoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para sanção/veto." },
      { status: 400 }
    );
  }

  const proposition = await prisma.proposition.findFirst({
    where: { id, chamberId: ctx.chamberId },
  });
  if (!proposition) {
    return NextResponse.json({ error: "Proposição não encontrada nesta Câmara." }, { status: 404 });
  }

  const data = parsed.data;
  const occurredAt = data.occurredAt ? new Date(data.occurredAt) : new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);
  const year = occurredAt.getUTCFullYear();

  if (
    (data.outcome === "VETOED_PARTIAL" || data.outcome === "VETOED_TOTAL") &&
    (!data.vetoReason || data.vetoReason.trim().length < 5)
  ) {
    return NextResponse.json(
      { error: "Informe as razões do veto (vetoReason) com pelo menos 5 caracteres." },
      { status: 400 }
    );
  }

  if (data.outcome === "TACIT_SANCTION") {
    if (
      proposition.status !== "SENT_FOR_SANCTION" ||
      !proposition.sanctionDeadlineAt ||
      occurredAt.getTime() < proposition.sanctionDeadlineAt.getTime()
    ) {
      return NextResponse.json(
        {
          error:
            "A sanção tácita só ocorre após o decurso integral do prazo de 15 dias úteis do Executivo (LOM Art. 58).",
        },
        { status: 409 }
      );
    }
  }

  if (data.outcome === "PUBLISH_GAZETTE") {
    const publishedAt = data.publishedAt ? new Date(data.publishedAt) : occurredAt;
    const baseDate =
      proposition.sanctionedOrVetoedAt ?? proposition.approvedAt ?? proposition.updatedAt;
    const elapsedDays = (publishedAt.getTime() - baseDate.getTime()) / MS_PER_DAY;
    const withinGazetteDeadline = elapsedDays <= config.officialGazetteDeadlineDays;

    const updated = await prisma.$transaction(async (tx) => {
      const prop = await tx.proposition.update({
        where: { id: proposition.id },
        data: { publishedAt },
      });
      await tx.propositionMovement.create({
        data: {
          chamberId: ctx.chamberId,
          propositionId: proposition.id,
          fromStatus: proposition.status,
          toStatus: proposition.status,
          stage: "Publicação no Diário Oficial",
          description: `Ato publicado no Diário Oficial (${
            withinGazetteDeadline
              ? `dentro do prazo de ${config.officialGazetteDeadlineDays} dias — LOM Art. 21 §1º`
              : `após o prazo de ${config.officialGazetteDeadlineDays} dias`
          }).`,
          actorUserId: ctx.session.userId,
        },
      });
      await markPntpCriteriaUpdated({
        chamberId: ctx.chamberId,
        codes: ["20.2", "20.8"],
        updatedAt: publishedAt,
        tx,
      });
      return prop;
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "PROPOSITION_PUBLISHED_GAZETTE",
      entityType: "Proposition",
      entityId: proposition.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      context: { withinGazetteDeadline, elapsedDays },
    });

    return NextResponse.json({
      proposition: updated,
      withinGazetteDeadline,
    });
  }

  // Sanção, Sanção Tácita ou Promulgação pela Câmara (inclusive de Contas/Decreto/Resolução/Veto derrubado)
  if (
    data.outcome === "SANCTIONED" ||
    data.outcome === "TACIT_SANCTION" ||
    data.outcome === "PROMULGATED" ||
    data.outcome === "VETO_OVERTURNED"
  ) {
    const newStatus =
      data.outcome === "SANCTIONED"
        ? "SANCTIONED"
        : data.outcome === "VETO_OVERTURNED"
        ? "VETO_OVERTURNED"
        : "PROMULGATED";

    const actType = mapPropositionToLegislativeActType(proposition.type);
    const publishedAt = data.publishedAt ? new Date(data.publishedAt) : occurredAt;
    const gazetteElapsedDays = (publishedAt.getTime() - occurredAt.getTime()) / MS_PER_DAY;
    const withinGazetteDeadline = gazetteElapsedDays <= config.officialGazetteDeadlineDays;

    const actCount = await prisma.legislativeAct.count({
      where: { chamberId: ctx.chamberId, type: actType, year },
    });
    const generatedActNumber = `${String(actCount + 1).padStart(3, "0")}/${year}`;
    const effectiveLawNumber =
      data.lawNumber?.trim() ||
      proposition.lawNumber ||
      `${actType.replace(/_/g, " ")} nº ${generatedActNumber}`;

    const result = await prisma.$transaction(async (tx) => {
      const prop = await tx.proposition.update({
        where: { id: proposition.id },
        data: {
          status: newStatus,
          sanctionedOrVetoedAt: occurredAt,
          lawNumber: effectiveLawNumber,
          publishedAt,
        },
      });

      const act = await tx.legislativeAct.upsert({
        where: {
          chamberId_type_number_year: {
            chamberId: ctx.chamberId,
            type: actType,
            number: data.lawNumber?.trim() || generatedActNumber,
            year,
          },
        },
        update: {
          title: data.actTitle || effectiveLawNumber,
          summary: proposition.summary,
          fullText: proposition.fullText,
          publishedAt,
          documentUrl: data.documentUrl ?? proposition.attachmentUrl,
          propositionId: proposition.id,
        },
        create: {
          chamberId: ctx.chamberId,
          type: actType,
          number: data.lawNumber?.trim() || generatedActNumber,
          year,
          title: data.actTitle || effectiveLawNumber,
          summary: proposition.summary,
          fullText: proposition.fullText,
          publishedAt,
          documentUrl: data.documentUrl ?? proposition.attachmentUrl,
          propositionId: proposition.id,
        },
      });

      const codesToUpdate =
        proposition.type === "CONTAS_PREFEITO" ? ["20.2", "20.3", "20.8"] : ["20.2", "20.3"];

      await markPntpCriteriaUpdated({
        chamberId: ctx.chamberId,
        codes: codesToUpdate,
        updatedAt: publishedAt,
        tx,
      });

      await tx.propositionMovement.create({
        data: {
          chamberId: ctx.chamberId,
          propositionId: proposition.id,
          fromStatus: proposition.status,
          toStatus: newStatus,
          stage:
            data.outcome === "TACIT_SANCTION"
              ? "Sanção Tácita & Promulgação (LOM Art. 58)"
              : data.outcome === "VETO_OVERTURNED"
              ? "Veto Rejeitado e Lei Promulgada"
              : newStatus === "SANCTIONED"
              ? "Sanção e Publicação"
              : "Promulgação e Publicação",
          description: `Registrado como ${effectiveLawNumber} e publicado automaticamente na Dimensão 20 do Portal da Transparência.`,
          actorUserId: ctx.session.userId,
        },
      });

      return { prop, act };
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: `PROPOSITION_${data.outcome}`,
      entityType: "Proposition",
      entityId: proposition.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      context: {
        lawNumber: effectiveLawNumber,
        legislativeActId: result.act.id,
        withinGazetteDeadline,
        officialGazetteDeadlineDays: config.officialGazetteDeadlineDays,
      },
    });

    return NextResponse.json({
      proposition: result.prop,
      legislativeAct: result.act,
      withinGazetteDeadline,
    });
  }

  if (data.outcome === "VETO_UPHELD") {
    const updated = await prisma.$transaction(async (tx) => {
      const prop = await tx.proposition.update({
        where: { id: proposition.id },
        data: {
          status: "VETO_UPHELD",
          sanctionedOrVetoedAt: occurredAt,
        },
      });
      await tx.propositionMovement.create({
        data: {
          chamberId: ctx.chamberId,
          propositionId: proposition.id,
          fromStatus: proposition.status,
          toStatus: "VETO_UPHELD",
          stage: "Veto Mantido pelo Plenário",
          description: "Veto do Executivo mantido em votação nominal aberta.",
          actorUserId: ctx.session.userId,
        },
      });
      return prop;
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "PROPOSITION_VETO_UPHELD",
      entityType: "Proposition",
      entityId: proposition.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json({ proposition: updated });
  }

  // VETOED_PARTIAL / VETOED_TOTAL
  const communicatedAt = data.vetoCommunicatedAt
    ? new Date(data.vetoCommunicatedAt)
    : occurredAt;
  const communicationHours =
    Math.abs(communicatedAt.getTime() - occurredAt.getTime()) / MS_PER_HOUR;
  const within48hCommunication = communicationHours <= 48;
  const vetoJudgmentDeadlineAt = new Date(
    occurredAt.getTime() + config.vetoJudgmentDeadlineDays * MS_PER_DAY
  );
  const newVetoStatus =
    data.outcome === "VETOED_PARTIAL" ? "VETOED_PARTIAL" : "VETOED_TOTAL";

  const updated = await prisma.$transaction(async (tx) => {
    const prop = await tx.proposition.update({
      where: { id: proposition.id },
      data: {
        status: newVetoStatus,
        sanctionedOrVetoedAt: occurredAt,
        vetoReason: data.vetoReason!.trim(),
        vetoJudgmentDeadlineAt,
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: proposition.id,
        fromStatus: proposition.status,
        toStatus: newVetoStatus,
        stage:
          data.outcome === "VETOED_PARTIAL"
            ? "Veto Parcial do Executivo"
            : "Veto Total do Executivo",
        description: `Veto recebido. Prazo de ${config.vetoJudgmentDeadlineDays} dias para julgamento pela Câmara até ${vetoJudgmentDeadlineAt.toISOString().slice(0, 10)} (RI Art. 113 / LOM Art. 58). Comunicação em ${Math.round(communicationHours)}h.`,
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3"],
      updatedAt: occurredAt,
      tx,
    });

    return prop;
  });

  await scanAndEscalateAlerts(ctx.chamberId, occurredAt);

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: `PROPOSITION_${data.outcome}`,
    entityType: "Proposition",
    entityId: proposition.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      within48hCommunication,
      communicationHours,
      vetoJudgmentDeadlineDays: config.vetoJudgmentDeadlineDays,
      vetoJudgmentDeadlineAt: vetoJudgmentDeadlineAt.toISOString(),
    },
    payload: { vetoReason: data.vetoReason },
  });

  return NextResponse.json({
    proposition: updated,
    within48hCommunication,
    vetoJudgmentDeadlineAt,
  });
}

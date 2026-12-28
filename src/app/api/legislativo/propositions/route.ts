import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  PropositionOrigin,
  PropositionType,
  QuorumType,
  TramitationRegime,
} from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import {
  evaluateProtocolAdvance,
  getChamberRegimentConfig,
  getPropositionRegimentalDefaults,
} from "@/lib/legislative/regiment-helpers";

const createPropositionSchema = z.object({
  type: z.nativeEnum(PropositionType),
  origin: z.nativeEnum(PropositionOrigin).optional(),
  authorCouncilorId: z.string().min(1).nullable().optional(),
  authorName: z.string().trim().min(2).max(200).optional(),
  summary: z.string().trim().min(10, "A ementa deve ter pelo menos 10 caracteres.").max(2000),
  fullText: z.string().trim().min(10, "O texto integral é obrigatório."),
  attachmentUrl: z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
      }
      return val;
    },
    z
      .string()
      .max(500)
      .refine(
        isSafeUploadOrHttpUrl,
        "Informe uma URL de anexo segura (/api/uploads/... ou http(s)://...)."
      )
      .nullable()
      .optional()
  ),
  regime: z.nativeEnum(TramitationRegime).default("ORDINARY"),
  quorumType: z.nativeEnum(QuorumType).optional(),
  requiredTurns: z.number().int().min(1).max(2).optional(),
  protocolledAt: z.string().datetime().optional(),
});

export async function GET() {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const [propositions, config] = await Promise.all([
    prisma.proposition.findMany({
      where: { chamberId: ctx.chamberId },
      orderBy: [{ year: "desc" }, { protocolledAt: "desc" }],
      include: {
        authorCouncilor: {
          select: { id: true, parliamentaryName: true, party: true },
        },
        movements: { orderBy: { createdAt: "desc" }, take: 10 },
        committeeReviews: {
          orderBy: { committee: { orderIndex: "asc" } },
          include: {
            committee: {
              select: { id: true, code: true, name: true, isMandatoryFirst: true },
            },
            rapporteur: { select: { id: true, parliamentaryName: true } },
            memberVotes: {
              include: { councilor: { select: { id: true, parliamentaryName: true } } },
            },
          },
        },
        amendments: {
          orderBy: { number: "asc" },
          include: {
            authorCouncilor: { select: { id: true, parliamentaryName: true } },
          },
        },
      },
    }),
    getChamberRegimentConfig(ctx.chamberId),
  ]);

  return NextResponse.json({ propositions, config });
}

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("legislative:protocol");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = createPropositionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para protocolo." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const protocolledAt = data.protocolledAt ? new Date(data.protocolledAt) : new Date();
  const year = protocolledAt.getUTCFullYear();
  const config = await getChamberRegimentConfig(ctx.chamberId);

  let resolvedAuthorCouncilorId = data.authorCouncilorId ?? null;
  let resolvedAuthorName = data.authorName?.trim() || "";

  if (resolvedAuthorCouncilorId) {
    const councilor = await prisma.councilorProfile.findFirst({
      where: { id: resolvedAuthorCouncilorId, chamberId: ctx.chamberId, isActive: true },
      select: { id: true, parliamentaryName: true },
    });
    if (!councilor) {
      return NextResponse.json(
        { error: "Vereador autor não encontrado nesta Câmara." },
        { status: 404 }
      );
    }
    if (!resolvedAuthorName) {
      resolvedAuthorName = councilor.parliamentaryName;
    }
  } else if (ctx.session.councilorId && data.origin !== "EXECUTIVE" && data.origin !== "TCE") {
    resolvedAuthorCouncilorId = ctx.session.councilorId;
    if (!resolvedAuthorName) {
      resolvedAuthorName = ctx.session.name;
    }
  }

  if (!resolvedAuthorName) {
    resolvedAuthorName =
      data.origin === "EXECUTIVE"
        ? "Poder Executivo Municipal"
        : ctx.session.name;
  }

  const defaults = getPropositionRegimentalDefaults(data.type, data.regime);
  const effectiveOrigin = data.origin ?? defaults.defaultOrigin;
  const effectiveQuorum =
    data.type === "EMENDA_LOM" ? "TWO_THIRDS" : data.quorumType ?? defaults.defaultQuorumType;
  const effectiveTurns =
    data.type === "EMENDA_LOM"
      ? 2
      : data.requiredTurns ?? defaults.requiredTurns;

  // Verifica antecedência mínima de protocolo (48h — RI Art. 102)
  const advanceCheck = await evaluateProtocolAdvance({
    chamberId: ctx.chamberId,
    protocolledAt,
    protocolAdvanceHours: config.protocolAdvanceHours,
  });

  // Numeração sequencial por Câmara/Ano (PROT-YYYY-NNNN) e por Tipo/Ano
  const [yearProtocolCount, lastTypeNumber] = await Promise.all([
    prisma.proposition.count({
      where: { chamberId: ctx.chamberId, year },
    }),
    prisma.proposition.findFirst({
      where: { chamberId: ctx.chamberId, type: data.type, year },
      orderBy: { number: "desc" },
      select: { number: true },
    }),
  ]);

  let seq = yearProtocolCount + 1;
  let protocolNumber = `PROT-${year}-${String(seq).padStart(4, "0")}`;
  while (
    await prisma.proposition.findUnique({
      where: { chamberId_protocolNumber: { chamberId: ctx.chamberId, protocolNumber } },
      select: { id: true },
    })
  ) {
    seq += 1;
    protocolNumber = `PROT-${year}-${String(seq).padStart(4, "0")}`;
  }

  const nextNumber = (lastTypeNumber?.number ?? 0) + 1;

  const lateWarningText = advanceCheck.lateForNextSession
    ? ` [lateForNextSession=true: protocolado a ${advanceCheck.hoursUntilNextSession}h da Sessão nº ${advanceCheck.nextSessionNumber}, inferior às ${config.protocolAdvanceHours}h exigidas pelo RI Art. 102]`
    : "";

  const proposition = await prisma.$transaction(async (tx) => {
    const created = await tx.proposition.create({
      data: {
        chamberId: ctx.chamberId,
        protocolNumber,
        number: nextNumber,
        year,
        type: data.type,
        origin: effectiveOrigin,
        authorCouncilorId: resolvedAuthorCouncilorId,
        authorName: resolvedAuthorName,
        summary: data.summary,
        fullText: data.fullText,
        attachmentUrl: data.attachmentUrl ?? null,
        regime: data.regime,
        quorumType: effectiveQuorum,
        requiredTurns: effectiveTurns,
        completedTurns: 0,
        requiresCommitteeOpinion: defaults.requiresCommitteeOpinion,
        status: "PROTOCOLLED",
        protocolledAt,
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: created.id,
        fromStatus: null,
        toStatus: "PROTOCOLLED",
        stage: advanceCheck.lateForNextSession
          ? "Protocolo Digital (Fora do prazo de 48h)"
          : "Protocolo Digital",
        description: `Proposição protocolada sob nº ${protocolNumber} (${data.type} nº ${nextNumber}/${year}).${lateWarningText}`,
        actorUserId: ctx.session.userId,
        createdAt: protocolledAt,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3"],
      updatedAt: protocolledAt,
      tx,
    });

    return created;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "PROPOSITION_PROTOCOLLED",
    entityType: "Proposition",
    entityId: proposition.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      protocolNumber,
      lateForNextSession: advanceCheck.lateForNextSession,
      nextSessionId: advanceCheck.nextSessionId,
      hoursUntilNextSession: advanceCheck.hoursUntilNextSession,
      protocolAdvanceHours: config.protocolAdvanceHours,
    },
    payload: {
      type: data.type,
      number: nextNumber,
      year,
      regime: data.regime,
      quorumType: effectiveQuorum,
    },
  });

  return NextResponse.json(
    {
      proposition,
      protocolCheck: advanceCheck,
    },
    { status: 201 }
  );
}

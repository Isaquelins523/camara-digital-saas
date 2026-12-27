import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AmendmentType } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { calculateCommitteeDeadline } from "@/lib/regiment";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

const createAmendmentSchema = z.object({
  propositionId: z.string().min(1),
  type: z.nativeEnum(AmendmentType),
  authorCouncilorId: z.string().min(1).optional(),
  summary: z.string().trim().min(8, "Informe o resumo da emenda.").max(1500),
  text: z.string().trim().min(10, "Informe o texto completo da emenda."),
});

export async function GET() {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const [amendments, config] = await Promise.all([
    prisma.amendment.findMany({
      where: { chamberId: ctx.chamberId },
      orderBy: { createdAt: "desc" },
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
        authorCouncilor: {
          select: { id: true, parliamentaryName: true, party: true },
        },
      },
    }),
    getChamberRegimentConfig(ctx.chamberId),
  ]);

  const enriched = amendments.map((a) => ({
    ...a,
    deadlineAt: calculateCommitteeDeadline({
      config,
      regime: "URGENCY_SIMPLE",
      fromDate: a.createdAt,
    }),
    viewRequestBlocked: true,
  }));

  return NextResponse.json({ amendments: enriched, config });
}

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("legislative:amendment_create");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = createAmendmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para emenda." },
      { status: 400 }
    );
  }

  const proposition = await prisma.proposition.findFirst({
    where: { id: parsed.data.propositionId, chamberId: ctx.chamberId },
  });
  if (!proposition) {
    return NextResponse.json(
      { error: "Proposição principal não encontrada nesta Câmara." },
      { status: 404 }
    );
  }

  if (
    ["ARCHIVED_UNCONSTITUTIONAL", "WITHDRAWN", "SANCTIONED", "PROMULGATED", "REJECTED"].includes(
      proposition.status
    )
  ) {
    return NextResponse.json(
      { error: "Não é possível apresentar emenda a proposição encerrada/arquivada." },
      { status: 409 }
    );
  }

  const authorCouncilorId =
    parsed.data.authorCouncilorId || ctx.session.councilorId || null;
  if (!authorCouncilorId) {
    return NextResponse.json(
      { error: "Informe o vereador autor da emenda." },
      { status: 400 }
    );
  }

  const author = await prisma.councilorProfile.findFirst({
    where: { id: authorCouncilorId, chamberId: ctx.chamberId, isActive: true },
    select: { id: true, parliamentaryName: true },
  });
  if (!author) {
    return NextResponse.json(
      { error: "Vereador autor não encontrado nesta Câmara." },
      { status: 404 }
    );
  }

  const lastAmendment = await prisma.amendment.findFirst({
    where: { propositionId: proposition.id, chamberId: ctx.chamberId },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const nextNumber = (lastAmendment?.number ?? 0) + 1;

  const now = new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);
  const urgencyDeadlineAt = calculateCommitteeDeadline({
    config,
    regime: "URGENCY_SIMPLE",
    fromDate: now,
  });

  const amendment = await prisma.$transaction(async (tx) => {
    const created = await tx.amendment.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: proposition.id,
        number: nextNumber,
        type: parsed.data.type,
        authorCouncilorId: author.id,
        summary: parsed.data.summary,
        text: parsed.data.text,
        status: "IN_COMMITTEE",
        createdAt: now,
      },
      include: {
        authorCouncilor: {
          select: { id: true, parliamentaryName: true, party: true },
        },
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: proposition.id,
        fromStatus: proposition.status,
        toStatus: proposition.status,
        stage: `Emenda nº ${nextNumber} (${parsed.data.type})`,
        description: `Emenda apresentada por ${author.parliamentaryName}. Prazo de comissão: ${config.committeeDeadlineUrgencyDays} dias (até ${urgencyDeadlineAt.toISOString().slice(0, 10)}); pedido de vista proibido (RI Art. 53 §2º).`,
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3", "20.5"],
      updatedAt: now,
      tx,
    });

    return created;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "AMENDMENT_CREATED",
    entityType: "Amendment",
    entityId: amendment.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      propositionId: proposition.id,
      type: parsed.data.type,
      number: nextNumber,
      urgencyDeadlineDays: config.committeeDeadlineUrgencyDays,
      deadlineAt: urgencyDeadlineAt.toISOString(),
      viewRequestBlocked: true,
    },
  });

  return NextResponse.json(
    {
      amendment,
      deadlineAt: urgencyDeadlineAt,
      urgencyDays: config.committeeDeadlineUrgencyDays,
      viewRequestBlocked: true,
    },
    { status: 201 }
  );
}

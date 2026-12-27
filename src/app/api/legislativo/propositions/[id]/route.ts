import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

const patchPropositionSchema = z.object({
  action: z.enum(["TRIAGE", "MARK_AWAITING_DISPATCH", "READ_IN_EXPEDIENT", "WITHDRAW"]),
  notes: z.string().trim().max(1000).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const proposition = await prisma.proposition.findFirst({
    where: { id, chamberId: ctx.chamberId },
    include: {
      authorCouncilor: { select: { id: true, parliamentaryName: true, party: true } },
      movements: { orderBy: { createdAt: "desc" } },
      committeeReviews: {
        orderBy: { committee: { orderIndex: "asc" } },
        include: {
          committee: true,
          rapporteur: { select: { id: true, parliamentaryName: true, party: true } },
          memberVotes: {
            include: { councilor: { select: { id: true, parliamentaryName: true, party: true } } },
          },
        },
      },
      amendments: {
        orderBy: { number: "asc" },
        include: {
          authorCouncilor: { select: { id: true, parliamentaryName: true, party: true } },
        },
      },
      legislativeActs: { orderBy: { publishedAt: "desc" } },
    },
  });

  if (!proposition) {
    return NextResponse.json({ error: "Proposição não encontrada." }, { status: 404 });
  }

  return NextResponse.json({ proposition });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:triage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = patchPropositionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Ação de triagem inválida." },
      { status: 400 }
    );
  }

  const existing = await prisma.proposition.findFirst({
    where: { id, chamberId: ctx.chamberId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Proposição não encontrada nesta Câmara." }, { status: 404 });
  }

  const now = new Date();
  let toStatus = existing.status;
  let stage = "Triagem Legislativa";
  let description = parsed.data.notes || "";
  const extraUpdate: Record<string, unknown> = {};

  switch (parsed.data.action) {
    case "TRIAGE":
      if (existing.status !== "PROTOCOLLED") {
        return NextResponse.json(
          { error: "Somente proposições protocoladas podem entrar em triagem." },
          { status: 409 }
        );
      }
      toStatus = "TRIAGE";
      stage = "Triagem Jurídica e Técnica";
      description = description || "Proposição em análise preliminar de técnica legislativa e admissibilidade.";
      break;

    case "MARK_AWAITING_DISPATCH":
      if (existing.status !== "PROTOCOLLED" && existing.status !== "TRIAGE") {
        return NextResponse.json(
          { error: "Proposição precisa estar protocolada ou em triagem para ir ao despacho." },
          { status: 409 }
        );
      }
      toStatus = "AWAITING_DISPATCH";
      stage = "Aguardando Despacho do Presidente";
      description = description || "Triagem concluída; encaminhada para despacho da Presidência.";
      break;

    case "READ_IN_EXPEDIENT":
      extraUpdate.readInExpedientAt = now;
      if (existing.status === "PROTOCOLLED" || existing.status === "TRIAGE" || existing.status === "AWAITING_DISPATCH") {
        toStatus = "READ_IN_EXPEDIENT";
      }
      stage = "Leitura no Expediente";
      description = description || "Proposição lida em Expediente de sessão plenária (marco para Contas/Prazos).";
      break;

    case "WITHDRAW":
      if (["SANCTIONED", "PROMULGATED", "ARCHIVED_UNCONSTITUTIONAL"].includes(existing.status)) {
        return NextResponse.json(
          { error: "Proposição já concluída/arquivada não pode ser retirada." },
          { status: 409 }
        );
      }
      toStatus = "WITHDRAWN";
      stage = "Retirada pelo Autor";
      description = description || "Proposição retirada formalmente pelo autor.";
      break;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const prop = await tx.proposition.update({
      where: { id: existing.id },
      data: {
        status: toStatus,
        ...extraUpdate,
      },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: existing.id,
        fromStatus: existing.status,
        toStatus,
        stage,
        description,
        actorUserId: ctx.session.userId,
      },
    });

    return prop;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: `PROPOSITION_${parsed.data.action}`,
    entityType: "Proposition",
    entityId: existing.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    payload: { fromStatus: existing.status, toStatus, notes: parsed.data.notes ?? null },
  });

  return NextResponse.json({ proposition: updated });
}

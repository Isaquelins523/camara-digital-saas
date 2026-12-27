import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

const viewRequestSchema = z.object({
  councilorId: z.string().min(1).optional(),
  isAmendmentReview: z.boolean().optional(),
  amendmentId: z.string().min(1).optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ reviewId: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:committee_vote");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { reviewId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = viewRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para pedido de vista." },
      { status: 400 }
    );
  }

  const review = await prisma.committeeReview.findFirst({
    where: { id: reviewId, chamberId: ctx.chamberId },
    include: {
      committee: {
        include: {
          members: { where: { isActive: true }, select: { councilorId: true } },
        },
      },
      proposition: {
        include: {
          amendments: {
            where: { status: { in: ["PROTOCOLLED", "IN_COMMITTEE"] } },
            select: { id: true },
          },
        },
      },
    },
  });

  if (!review) {
    return NextResponse.json(
      { error: "Parecer de comissão não encontrado nesta Câmara." },
      { status: 404 }
    );
  }

  // RI Art. 53 §2º & Art. 118 §1º: Pedido de vista PROIBIDO em Urgência e em Emendas!
  if (
    review.proposition.regime === "URGENCY_SIMPLE" ||
    review.proposition.regime === "URGENCY_SPECIAL"
  ) {
    return NextResponse.json(
      {
        error:
          "Pedido de vista proibido em proposições em regime de Urgência Simples ou Urgência Especial (RI Art. 53 §2º / Art. 118 §1º).",
      },
      { status: 400 }
    );
  }

  if (parsed.data.isAmendmentReview || parsed.data.amendmentId) {
    return NextResponse.json(
      {
        error:
          "Pedido de vista proibido na apreciação de Emendas (RI Art. 53 §2º).",
      },
      { status: 400 }
    );
  }

  if (review.status === "CONCLUDED" || review.status === "DISPENSED_BY_PLENARY") {
    return NextResponse.json(
      { error: "Não é possível pedir vista após conclusão ou dispensa do parecer." },
      { status: 409 }
    );
  }

  const requesterId =
    ctx.session.role === "SUPER_ADMIN" && parsed.data.councilorId
      ? parsed.data.councilorId
      : ctx.session.councilorId;

  if (!requesterId) {
    return NextResponse.json(
      { error: "Usuário autenticado não possui perfil de vereador." },
      { status: 403 }
    );
  }

  const isMember = review.committee.members.some((m) => m.councilorId === requesterId);
  if (!isMember) {
    return NextResponse.json(
      { error: `Somente membros ativos da ${review.committee.code} podem pedir vista.` },
      { status: 403 }
    );
  }

  const now = new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);
  const viewDeadlineAt = new Date(
    now.getTime() + config.committeeViewRequestDays * 24 * 60 * 60 * 1000
  );

  const updated = await prisma.committeeReview.update({
    where: { id: review.id },
    data: {
      status: "VIEW_REQUESTED",
      viewRequestedById: requesterId,
      viewDeadlineAt,
    },
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "COMMITTEE_VIEW_REQUESTED",
    entityType: "CommitteeReview",
    entityId: review.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      committeeCode: review.committee.code,
      propositionId: review.propositionId,
      viewRequestedById: requesterId,
      viewRequestDays: config.committeeViewRequestDays,
      viewDeadlineAt: viewDeadlineAt.toISOString(),
      reason: parsed.data.reason ?? null,
    },
  });

  return NextResponse.json({
    review: updated,
    viewDeadlineAt,
    viewRequestDays: config.committeeViewRequestDays,
  });
}

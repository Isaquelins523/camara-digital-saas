import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AmendmentStatus } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";

const updateAmendmentSchema = z.object({
  status: z.nativeEnum(AmendmentStatus),
  opinionNote: z.string().trim().min(3).max(2000).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  if (
    !hasPermission(ctx.session.role, "legislative:committee_vote") &&
    !hasPermission(ctx.session.role, "legislative:agenda_manage")
  ) {
    return NextResponse.json(
      { error: "Permissão insuficiente para atualizar parecer de emenda." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateAmendmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para emenda." },
      { status: 400 }
    );
  }

  const existing = await prisma.amendment.findFirst({
    where: { id, chamberId: ctx.chamberId },
    include: { proposition: { select: { id: true, status: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Emenda não encontrada nesta Câmara." }, { status: 404 });
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const am = await tx.amendment.update({
      where: { id: existing.id },
      data: { status: parsed.data.status },
    });

    await tx.propositionMovement.create({
      data: {
        chamberId: ctx.chamberId,
        propositionId: existing.propositionId,
        fromStatus: existing.proposition.status,
        toStatus: existing.proposition.status,
        stage: `Parecer / Deliberação de Emenda nº ${existing.number}`,
        description: `Emenda nº ${existing.number} atualizada para ${parsed.data.status}. ${
          parsed.data.opinionNote ?? ""
        }`.trim(),
        actorUserId: ctx.session.userId,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["20.3", "20.5"],
      updatedAt: now,
      tx,
    });

    return am;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "AMENDMENT_STATUS_UPDATED",
    entityType: "Amendment",
    entityId: existing.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    payload: {
      fromStatus: existing.status,
      toStatus: parsed.data.status,
      opinionNote: parsed.data.opinionNote ?? null,
    },
  });

  return NextResponse.json({ amendment: updated });
}

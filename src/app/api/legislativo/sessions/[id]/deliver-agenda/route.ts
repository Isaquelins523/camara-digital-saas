import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import {
  evaluateAgendaDeliveryAdvance,
  getChamberRegimentConfig,
} from "@/lib/legislative/regiment-helpers";

const deliverAgendaSchema = z.object({
  deliveredAt: z.string().datetime().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:agenda_manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const parsed = deliverAgendaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data de entrega inválida." }, { status: 400 });
  }

  const session = await prisma.legislativeSession.findFirst({
    where: { id, chamberId: ctx.chamberId },
  });
  if (!session) {
    return NextResponse.json({ error: "Sessão não encontrada nesta Câmara." }, { status: 404 });
  }

  const deliveredAt = parsed.data.deliveredAt ? new Date(parsed.data.deliveredAt) : new Date();
  const config = await getChamberRegimentConfig(ctx.chamberId);

  const check = evaluateAgendaDeliveryAdvance({
    deliveredAt,
    scheduledAt: session.scheduledAt,
    agendaDeliveryAdvanceHours: config.agendaDeliveryAdvanceHours,
  });

  const updated = await prisma.legislativeSession.update({
    where: { id: session.id },
    data: { agendaDeliveredAt: deliveredAt },
  });

  await markPntpCriteriaUpdated({
    chamberId: ctx.chamberId,
    codes: ["20.4"],
    updatedAt: deliveredAt,
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "SESSION_AGENDA_DIGITAL_DELIVERED",
    entityType: "LegislativeSession",
    entityId: session.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      deliveredAt: deliveredAt.toISOString(),
      scheduledAt: session.scheduledAt.toISOString(),
      onTime: check.onTime,
      hoursBeforeSession: check.hoursBeforeSession,
      requiredAdvanceHours: config.agendaDeliveryAdvanceHours,
    },
  });

  return NextResponse.json({
    session: updated,
    deliveryCheck: check,
    requiredAdvanceHours: config.agendaDeliveryAdvanceHours,
  });
}

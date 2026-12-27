import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { resolveFuelAlertSchema } from "@/lib/internal/fleet";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = resolveFuelAlertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Justificativa de resolução é obrigatória.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.fuelAlert.findFirst({
    where: { id, chamberId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Alerta de combustível não encontrado." }, { status: 404 });
  }
  if (existing.resolved) {
    return NextResponse.json(
      { error: "Este alerta já foi resolvido anteriormente." },
      { status: 409 }
    );
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updatedAlert = await tx.fuelAlert.update({
      where: { id: existing.id },
      data: {
        resolved: true,
        resolvedNote: parsed.data.resolvedNote,
        resolvedAt: now,
      },
    });

    const syncedPntpAlerts = await tx.pntpAlertNotification.updateMany({
      where: {
        chamberId,
        sourceType: "FUEL_ANOMALY",
        sourceId: { in: [existing.id, existing.fuelLogId] },
        resolvedAt: null,
      },
      data: {
        resolvedAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        chamberId,
        userId: session.userId,
        userRole: session.role,
        action: "FUEL_ALERT_RESOLVED",
        entityType: "FuelAlert",
        entityId: updatedAlert.id,
        ipAddress: extractClientIp(req.headers),
        userAgent: req.headers.get("user-agent"),
        payloadJson: {
          alertType: updatedAlert.alertType,
          fuelLogId: updatedAlert.fuelLogId,
          vehicleId: updatedAlert.vehicleId,
          resolvedNote: parsed.data.resolvedNote,
          resolvedPntpNotifications: syncedPntpAlerts.count,
        },
      },
    });

    return {
      alert: updatedAlert,
      resolvedPntpNotifications: syncedPntpAlerts.count,
    };
  });

  return NextResponse.json(result);
}

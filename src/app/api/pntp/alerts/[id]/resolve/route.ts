import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("transparency:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;

  const alert = await prisma.pntpAlertNotification.findFirst({
    where: { id, chamberId: ctx.chamberId },
  });

  if (!alert) {
    return NextResponse.json(
      { error: "Alerta não encontrado nesta Câmara." },
      { status: 404 }
    );
  }

  const now = new Date();
  const updated = await prisma.pntpAlertNotification.update({
    where: { id: alert.id },
    data: { resolvedAt: now },
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "PNTP_ALERT_RESOLVED",
    entityType: "PntpAlertNotification",
    entityId: alert.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    payload: {
      sourceType: alert.sourceType,
      sourceId: alert.sourceId,
      severity: alert.severity,
    },
  });

  return NextResponse.json({ alert: updated });
}

import { NextRequest, NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { scanAndEscalateAlerts } from "@/lib/pntp-sync";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("pntp:alerts_view");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const result = await scanAndEscalateAlerts(ctx.chamberId);

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "PNTP_ALERTS_SCANNED",
    entityType: "PntpAlertNotification",
    entityId: ctx.chamberId,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    payload: result,
  });

  return NextResponse.json({
    chamberId: ctx.chamberId,
    ...result,
  });
}

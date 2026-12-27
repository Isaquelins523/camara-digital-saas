import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, getSession, revokeUserSession } from "@/lib/auth";
import { createAuditLog } from "@/lib/audit";
import { extractClientIp } from "@/lib/tenant";

export async function POST(request: NextRequest) {
  const rawToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSession();

  try {
    await revokeUserSession(session?.sid, rawToken);
  } catch (error) {
    console.error("[auth/logout] failed to revoke UserSession:", error);
  }

  if (session) {
    try {
      await createAuditLog({
        chamberId: session.chamberId,
        userId: session.userId,
        userRole: session.role,
        action: "AUTH_LOGOUT",
        entityType: "User",
        entityId: session.userId,
        ipAddress: extractClientIp(request.headers),
        userAgent: request.headers.get("user-agent") || undefined,
        context: session.sid ? { sessionId: session.sid } : undefined,
      });
    } catch (error) {
      console.error("[auth/logout] failed to write audit log:", error);
    }
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}

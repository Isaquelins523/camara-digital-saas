import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { captureServerError, logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const patchErrorSchema = z.object({
  resolved: z.boolean(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = request.headers.get("x-request-id");
  let userId: string | null = null;
  let chamberId: string | null = null;
  let errorEventId: string | null = null;

  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { error: "Autenticação obrigatória." },
        { status: 401 }
      );
    }

    userId = session.userId;
    chamberId = session.chamberId;

    if (session.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao Super Administrador da plataforma." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const cleanId = id?.trim();
    if (!cleanId) {
      return NextResponse.json(
        { error: "Identificador do evento de erro inválido." },
        { status: 400 }
      );
    }
    errorEventId = cleanId;

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { error: "Corpo JSON inválido." },
        { status: 400 }
      );
    }

    const parsed = patchErrorSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Payload inválido. Informe { resolved: boolean }." },
        { status: 400 }
      );
    }

    const existing = await prisma.systemErrorEvent.findUnique({
      where: { id: cleanId },
      select: {
        id: true,
        chamberId: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Evento de erro não encontrado." },
        { status: 404 }
      );
    }

    const now = new Date();
    const updated = await prisma.systemErrorEvent.update({
      where: { id: cleanId },
      data: {
        resolved: parsed.data.resolved,
        resolvedAt: parsed.data.resolved ? now : null,
        resolvedByUserId: parsed.data.resolved ? session.userId : null,
      },
    });

    await createAuditLog({
      chamberId: existing.chamberId ?? session.chamberId,
      userId: session.userId,
      userRole: session.role,
      action: parsed.data.resolved
        ? "SYSTEM_ERROR_RESOLVED"
        : "SYSTEM_ERROR_REOPENED",
      entityType: "SystemErrorEvent",
      entityId: updated.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        resolved: parsed.data.resolved,
        source: updated.source,
        route: updated.route,
      },
    });

    return NextResponse.json({ errorEvent: updated }, { status: 200 });
  } catch (error) {
    logError("api.admin.observability.error_patch_failed", {
      requestId,
      userId,
      chamberId,
      errorEventId,
      error,
    });
    await captureServerError({
      requestId,
      chamberId,
      userId,
      route: `/api/admin/observability/errors/${errorEventId ?? "unknown"}`,
      statusCode: 500,
      error,
    });
    return NextResponse.json(
      { error: "Erro interno ao atualizar status do incidente." },
      { status: 500 }
    );
  }
}

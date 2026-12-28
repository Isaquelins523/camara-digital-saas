import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { logError, sanitizeSensitiveText } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { extractClientIp, getCurrentChamber } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,128}$/;

const clientErrorSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  stack: z.string().max(8000).optional().nullable(),
  pathname: z.string().trim().min(1).max(500),
  requestId: z.string().trim().max(128).optional().nullable(),
  digest: z.string().trim().max(128).optional().nullable(),
  userAgent: z.string().max(500).optional().nullable(),
});

function normalizeRequestId(
  bodyRequestId: string | null | undefined,
  headerRequestId: string | null
): string | null {
  const candidate = bodyRequestId?.trim() || headerRequestId?.trim() || "";
  if (!candidate) return null;
  if (SAFE_REQUEST_ID_REGEX.test(candidate)) {
    return candidate;
  }
  const cleaned = candidate.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 128);
  return cleaned.length > 0 ? cleaned : null;
}

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request.headers);

  const rateLimit = checkRateLimit({
    key: `client-error:${clientIp}`,
    limit: 15,
    windowMs: 60_000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Limite de envio de erros excedido. Tente novamente em instantes." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  try {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { error: "Payload JSON inválido." },
        { status: 400 }
      );
    }

    const parsed = clientErrorSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados do erro de cliente inválidos." },
        { status: 400 }
      );
    }

    const sanitizedMessage =
      sanitizeSensitiveText(parsed.data.message).trim().slice(0, 2000) ||
      "Erro inesperado na interface";
    const sanitizedStack = parsed.data.stack
      ? sanitizeSensitiveText(parsed.data.stack).slice(0, 8000)
      : null;
    const sanitizedPathname =
      sanitizeSensitiveText(parsed.data.pathname).trim().slice(0, 500) || "/";
    const rawUserAgent =
      parsed.data.userAgent ?? request.headers.get("user-agent") ?? null;
    const sanitizedUserAgent = rawUserAgent
      ? sanitizeSensitiveText(rawUserAgent).trim().slice(0, 500)
      : null;
    const sanitizedDigest = parsed.data.digest
      ? sanitizeSensitiveText(parsed.data.digest).trim().slice(0, 128)
      : null;
    const boundedRequestId = normalizeRequestId(
      parsed.data.requestId,
      request.headers.get("x-request-id")
    );

    const [chamber, session] = await Promise.all([
      getCurrentChamber().catch(() => null),
      getSession().catch(() => null),
    ]);

    const created = await prisma.systemErrorEvent.create({
      data: {
        source: "CLIENT",
        requestId: boundedRequestId,
        chamberId: chamber?.id ?? null,
        userId: session?.userId ?? null,
        route: sanitizedPathname,
        errorName: "ClientError",
        message: sanitizedMessage,
        stack: sanitizedStack,
        digest: sanitizedDigest,
        userAgent: sanitizedUserAgent,
        ipAddress: clientIp,
      },
      select: { id: true },
    });

    return NextResponse.json({ id: created.id }, { status: 201 });
  } catch (error) {
    logError("api.observability.client_error_failed", {
      requestId: request.headers.get("x-request-id"),
      error,
    });
    return NextResponse.json(
      { error: "Não foi possível registrar o erro do navegador." },
      { status: 500 }
    );
  }
}

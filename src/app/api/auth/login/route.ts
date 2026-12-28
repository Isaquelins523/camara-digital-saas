import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  createUserSession,
  getSessionCookieOptions,
  verifyPassword,
} from "@/lib/auth";
import { createAuditLog } from "@/lib/audit";
import { getDefaultHomeForRole } from "@/lib/rbac";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  extractClientIp,
  extractRequestHostHeader,
  resolveChamberForRequest,
  resolveTenantFromHost,
} from "@/lib/tenant";

const DUMMY_BCRYPT_HASH =
  "$2b$10$2Rk/lgoIQXiEztDo7rAp7.mkMVOpod0ByyHetY.eGij.RtyaVUnPi";

const loginSchema = z.object({
  email: z.string().email("Informe um e-mail válido."),
  password: z.string().min(4, "Informe a senha."),
  chamberSlug: z.string().trim().min(2).max(80).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const ipAddress = extractClientIp(request.headers);
    const ipLimit = checkRateLimit({
      key: `auth:login:ip:${ipAddress}`,
      limit: 15,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error:
            "Muitas tentativas de login. Aguarde alguns minutos e tente novamente.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados de acesso inválidos." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const hostHeader = extractRequestHostHeader(request.headers, request.nextUrl.host);
    const hostResolution = resolveTenantFromHost(hostHeader);

    // Em subdomínio ou domínio customizado, o host manda; em localhost/domínio raiz, aceita chamberSlug explícito
    const explicitSlug =
      hostResolution.source === "default"
        ? parsed.data.chamberSlug?.trim().toLowerCase() ||
          request.nextUrl.searchParams.get("chamber")?.trim().toLowerCase() ||
          null
        : null;

    const chamber = await resolveChamberForRequest({
      hostHeader,
      explicitSlug,
      source: explicitSlug ? "query" : hostResolution.source,
    });

    if (!chamber) {
      return NextResponse.json(
        { error: "Câmara Municipal não encontrada ou inativa." },
        { status: 404 }
      );
    }

    const accountLimit = checkRateLimit({
      key: `auth:login:account:${chamber.id}:${email}`,
      limit: 8,
      windowMs: 15 * 60 * 1000,
    });
    if (!accountLimit.allowed) {
      return NextResponse.json(
        {
          error:
            "Muitas tentativas para este usuário. Aguarde alguns minutos e tente novamente.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(accountLimit.retryAfterSeconds) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: {
        chamberId_email: {
          chamberId: chamber.id,
          email,
        },
      },
      include: {
        councilorProfile: { select: { id: true } },
      },
    });

    if (!user || !user.isActive) {
      await verifyPassword(parsed.data.password, DUMMY_BCRYPT_HASH);
      return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
    }

    const passwordValid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!passwordValid) {
      return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
    }

    const userAgent = request.headers.get("user-agent") || undefined;

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const { token, sessionId } = await createUserSession({
      payload: {
        userId: user.id,
        chamberId: chamber.id,
        chamberSlug: chamber.slug,
        chamberCustomDomain: chamber.customDomain,
        role: user.role,
        name: user.name,
        email: user.email,
        councilorId: user.councilorProfile?.id ?? null,
      },
      ipAddress,
      userAgent,
    });

    await createAuditLog({
      chamberId: chamber.id,
      userId: user.id,
      userRole: user.role,
      action: "AUTH_LOGIN",
      entityType: "User",
      entityId: user.id,
      ipAddress,
      userAgent,
      context: { chamberSlug: chamber.slug, sessionId },
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        chamberId: chamber.id,
        chamberSlug: chamber.slug,
        chamberName: chamber.name,
        councilorId: user.councilorProfile?.id ?? null,
      },
      redirectTo: getDefaultHomeForRole(user.role),
    });

    const forwardedProto = request.headers.get("x-forwarded-proto");
    const isHttps =
      forwardedProto === "https" || request.nextUrl.protocol === "https:";
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(isHttps));
    return response;
  } catch (error) {
    console.error("[auth/login] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao autenticar usuário." },
      { status: 500 }
    );
  }
}

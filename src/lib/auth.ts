import crypto from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import { getCurrentChamber } from "./tenant";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
  getSessionCookieOptions,
  type SessionPayload,
} from "./jwt";
import { hasPermission, type AppUserRole, type Permission } from "./rbac";

export {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
  getSessionCookieOptions,
};
export type { SessionPayload };

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * Cria sessão persistida na tabela `UserSession` (permite revogação imediata no logout
 * ou desativação do usuário/câmara) e retorna o JWT assinado.
 */
export async function createUserSession(params: {
  payload: Omit<SessionPayload, "sid">;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  const token = await signSessionToken({
    ...params.payload,
    sid: sessionId,
  });

  await prisma.userSession.create({
    data: {
      id: sessionId,
      chamberId: params.payload.chamberId,
      userId: params.payload.userId,
      tokenHash: hashSessionToken(token),
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
      expiresAt,
    },
  });

  return { token, sessionId, expiresAt };
}

/**
 * Revoga a sessão persistida no banco de dados (impede replay do cookie após logout).
 */
export async function revokeUserSession(sessionId?: string | null, rawToken?: string | null) {
  if (!process.env.DATABASE_URL) return;

  if (sessionId) {
    await prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return;
  }

  if (rawToken) {
    await prisma.userSession.updateMany({
      where: { tokenHash: hashSessionToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

/**
 * Valida token JWT + estado real da sessão, usuário e Câmara no PostgreSQL.
 * Rejeita sessões revogadas, expiradas, usuários inativos ou Câmaras inativas.
 */
export async function verifyActiveSessionToken(token: string): Promise<SessionPayload | null> {
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  if (!process.env.DATABASE_URL) {
    return null;
  }

  const now = new Date();

  if (payload.sid) {
    const dbSession = await prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          select: {
            id: true,
            isActive: true,
            role: true,
            name: true,
            email: true,
            councilorProfile: { select: { id: true } },
          },
        },
        chamber: {
          select: {
            id: true,
            slug: true,
            customDomain: true,
            isActive: true,
          },
        },
      },
    });

    if (
      !dbSession ||
      dbSession.revokedAt !== null ||
      dbSession.expiresAt <= now ||
      dbSession.userId !== payload.userId ||
      dbSession.chamberId !== payload.chamberId ||
      dbSession.tokenHash !== hashSessionToken(token) ||
      !dbSession.user.isActive ||
      !dbSession.chamber.isActive
    ) {
      return null;
    }

    return {
      sid: dbSession.id,
      userId: dbSession.user.id,
      chamberId: dbSession.chamber.id,
      chamberSlug: dbSession.chamber.slug,
      chamberCustomDomain: dbSession.chamber.customDomain,
      role: dbSession.user.role,
      name: dbSession.user.name,
      email: dbSession.user.email,
      councilorId: dbSession.user.councilorProfile?.id ?? null,
    };
  }

  // Fallback seguro para tokens legados sem `sid`: ainda exige usuário e Câmara ativos no banco
  const user = await prisma.user.findFirst({
    where: {
      id: payload.userId,
      chamberId: payload.chamberId,
      isActive: true,
      chamber: { isActive: true },
    },
    include: {
      chamber: { select: { slug: true, customDomain: true } },
      councilorProfile: { select: { id: true } },
    },
  });

  if (!user) return null;

  return {
    userId: user.id,
    chamberId: user.chamberId,
    chamberSlug: user.chamber.slug,
    chamberCustomDomain: user.chamber.customDomain,
    role: user.role,
    name: user.name,
    email: user.email,
    councilorId: user.councilorProfile?.id ?? null,
  };
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyActiveSessionToken(token);
}

export async function requireAuth(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  // Garante isolamento multi-câmara também no servidor (inclusive para domínios customizados e tenants inativos/desconhecidos)
  const currentChamber = await getCurrentChamber();
  if (
    session.role !== "SUPER_ADMIN" &&
    (!currentChamber || session.chamberId !== currentChamber.id)
  ) {
    redirect("/login?error=wrong_chamber");
  }

  return session;
}

export async function requireRole(allowedRoles: readonly AppUserRole[]): Promise<SessionPayload> {
  const session = await requireAuth();
  if (!allowedRoles.includes(session.role)) {
    redirect("/dashboard?error=forbidden");
  }
  return session;
}

export async function requirePermission(permission: Permission): Promise<SessionPayload> {
  const session = await requireAuth();
  if (!hasPermission(session.role, permission)) {
    redirect("/dashboard?error=forbidden");
  }
  return session;
}

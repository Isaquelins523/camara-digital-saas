import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";
import type { AppUserRole } from "./rbac";

export const SESSION_COOKIE_NAME = "camara_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 horas

const DEV_FALLBACK_SECRET = "dev-camara-digital-saas-secret-key-change-in-production-2026";

export interface SessionPayload {
  sid?: string;
  userId: string;
  chamberId: string;
  chamberSlug: string;
  chamberCustomDomain?: string | null;
  role: AppUserRole;
  name: string;
  email: string;
  councilorId: string | null;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET?.trim();

  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32 || secret === DEV_FALLBACK_SECRET) {
      throw new Error(
        "Configuração insegura: defina AUTH_SECRET com no mínimo 32 caracteres aleatórios em produção."
      );
    }
    return new TextEncoder().encode(secret);
  }

  return new TextEncoder().encode(secret || DEV_FALLBACK_SECRET);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.userId !== "string" ||
      typeof payload.chamberId !== "string" ||
      typeof payload.chamberSlug !== "string" ||
      typeof payload.role !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.email !== "string"
    ) {
      return null;
    }

    return {
      sid: typeof payload.sid === "string" ? payload.sid : undefined,
      userId: payload.userId,
      chamberId: payload.chamberId,
      chamberSlug: payload.chamberSlug,
      chamberCustomDomain:
        typeof payload.chamberCustomDomain === "string" ? payload.chamberCustomDomain : null,
      role: payload.role as AppUserRole,
      name: payload.name,
      email: payload.email,
      councilorId: typeof payload.councilorId === "string" ? payload.councilorId : null,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(isHttps?: boolean) {
  const secure =
    typeof isHttps === "boolean"
      ? isHttps
      : process.env.COOKIE_SECURE === "true" ||
        (process.env.NODE_ENV === "production" &&
          (process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false));

  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

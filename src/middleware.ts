import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/jwt";
import { canAccessPath, getRequiredRolesForPath } from "./lib/rbac";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
  doesSessionMatchHostTenant,
  extractRequestHostHeader,
  isValidChamberSlug,
  resolveTenantFromHost,
  type ChamberResolutionSource,
} from "./lib/tenant-edge";

/**
 * Middleware multi-câmara e RBAC:
 * - Resolve o slug/host da Câmara via x-forwarded-host / host (Caddy 2).
 * - Mantém Portal da Transparência (/transparencia), /painel-tv, /mapa-do-site e / 100% públicos (PNTP 1.1).
 * - Protege rotas internas (/dashboard, /legislativo, /mesa, /vereador, /patrimonio, /frota, /alertas, /admin).
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const hostHeader = extractRequestHostHeader(request.headers, request.nextUrl.host);
  const hostResolution = resolveTenantFromHost(hostHeader);

  // Só permite ?chamber=<slug> em ambiente local/domínio raiz (nunca sobrescreve subdomínio/domínio customizado)
  const rawQueryChamber = request.nextUrl.searchParams.get("chamber")?.trim().toLowerCase();
  const useQueryOverride =
    hostResolution.source === "default" && Boolean(rawQueryChamber);

  const chamberSlug = useQueryOverride ? rawQueryChamber! : hostResolution.slug;
  const chamberSource: ChamberResolutionSource = useQueryOverride
    ? "query"
    : hostResolution.source;

  const requestHeaders = new Headers(request.headers);
  // Sobrescreve headers internos para impedir spoofing externo
  if (chamberSlug !== null) {
    requestHeaders.set(
      CHAMBER_SLUG_HEADER,
      isValidChamberSlug(chamberSlug) ? chamberSlug : "__invalid__"
    );
  } else {
    requestHeaders.delete(CHAMBER_SLUG_HEADER);
  }
  requestHeaders.set(CHAMBER_SOURCE_HEADER, chamberSource);
  if (hostResolution.cleanHost) {
    requestHeaders.set(CHAMBER_HOST_HEADER, hostResolution.cleanHost);
  } else {
    requestHeaders.delete(CHAMBER_HOST_HEADER);
  }

  // Rotas públicas ou estáticas passam direto com o contexto da Câmara resolvido
  const requiredRoles = getRequiredRolesForPath(pathname);
  if (!requiredRoles) {
    return NextResponse.next({
      request: { headers: requestHeaders },
    });
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Autenticação obrigatória." }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const session = await verifySessionToken(token);
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sessão expirada ou inválida." }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }

  // Isolamento SaaS: bloqueia sessão pertencente a outra Câmara (suportando subdomínio e customDomain, inclusive 2 rótulos e www.)
  const matchesTenant = doesSessionMatchHostTenant({
    sessionRole: session.role,
    sessionChamberSlug: session.chamberSlug,
    sessionChamberCustomDomain: session.chamberCustomDomain,
    resolvedSlug: chamberSlug,
    resolvedSource: chamberSource,
    cleanHost: hostResolution.cleanHost,
  });

  if (!matchesTenant) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Sessão pertence a outra Câmara Municipal." },
        { status: 403 }
      );
    }
    const loginUrl = new URL("/login?error=wrong_chamber", request.url);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }

  if (!canAccessPath(session.role, pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Acesso negado para este perfil." }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/dashboard?error=forbidden", request.url));
  }

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

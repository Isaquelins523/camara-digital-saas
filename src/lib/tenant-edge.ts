/**
 * Helpers Multi-Câmara isomórficos (Edge-safe, sem Prisma/Node APIs)
 * para uso em Next.js Middleware e Route Handlers.
 */

export const DEFAULT_CHAMBER_SLUG = process.env.DEFAULT_CHAMBER_SLUG || "angical-pi";
export const CHAMBER_SLUG_HEADER = "x-chamber-slug";
export const CHAMBER_SOURCE_HEADER = "x-chamber-source";
export const CHAMBER_HOST_HEADER = "x-chamber-host";

export type ChamberResolutionSource = "query" | "subdomain" | "custom_domain" | "default";

export interface TenantHostResolution {
  slug: string | null;
  source: ChamberResolutionSource;
  cleanHost: string | null;
}

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export function isValidChamberSlug(value: string | null | undefined): value is string {
  if (!value) return false;
  return SLUG_REGEX.test(value.trim().toLowerCase());
}

export function normalizeHostHeader(hostHeader: string | null | undefined): string | null {
  if (!hostHeader) return null;
  const first = hostHeader.split(",")[0]?.trim().toLowerCase();
  if (!first) return null;

  // IPv6 entre colchetes, ex.: [::1]:3000 ou [2001:db8::1]
  if (first.startsWith("[")) {
    const endBracket = first.indexOf("]");
    if (endBracket <= 1) return null;
    const ipv6 = first.slice(1, endBracket).trim();
    return ipv6 || null;
  }

  // IPv6 sem colchetes (contém múltiplos ":", ex.: ::1 ou 2001:db8::1 vindo de x-chamber-host)
  const firstColon = first.indexOf(":");
  const lastColon = first.lastIndexOf(":");
  if (firstColon !== -1 && firstColon !== lastColon) {
    return /^[0-9a-f:.]+$/.test(first) ? first : null;
  }

  // Hostname ou IPv4 com porta opcional (ex.: camaratanque.org:443, localhost.:3000)
  const withoutPort = firstColon !== -1 ? first.slice(0, firstColon) : first;
  // Remove ponto final de FQDN (ex.: camaratanque.org. -> camaratanque.org, localhost. -> localhost)
  const host = withoutPort.replace(/\.+$/, "");
  if (!host) return null;

  // Rejeita rótulos vazios (ex.: "angical-pi..org", ".example.org") ou espaços
  if (host.startsWith(".") || host.includes("..") || /\s/.test(host)) {
    return null;
  }

  return host;
}

function normalizeBaseDomain(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  const withoutScheme = trimmed.replace(/^https?:\/\//, "");
  const authority = withoutScheme.split("/")[0]?.replace(/^\.+/, "") ?? "";
  return normalizeHostHeader(authority);
}

/**
 * Seleciona o header de host efetivo da requisição respeitando proxy reverso Caddy 2.
 * Ignora x-forwarded-host vazio/apenas espaços (fazendo fallback para host), mas preserva
 * valores não-vazios malformados (ex.: ",") para que o resolvedor falhe fechado (fail-closed).
 */
export function extractRequestHostHeader(
  headerGetter: Pick<Headers, "get">,
  fallbackHost?: string | null
): string | null {
  const forwardedHost = headerGetter.get("x-forwarded-host");
  if (forwardedHost !== null && forwardedHost.trim() !== "") {
    return forwardedHost;
  }
  const host = headerGetter.get("host");
  if (host !== null && host.trim() !== "") {
    return host;
  }
  return fallbackHost ?? null;
}

export function isLocalOrIpHost(cleanHost: string | null): boolean {
  if (!cleanHost) return false;
  if (cleanHost === "localhost" || cleanHost === "127.0.0.1" || cleanHost === "::1") {
    return true;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(cleanHost)) {
    return cleanHost.split(".").every((octet) => Number(octet) <= 255);
  }
  if (cleanHost.includes(":") && /^[0-9a-f:.]+$/i.test(cleanHost)) {
    return true;
  }
  return false;
}

/**
 * Resolve o slug da Câmara e a origem da resolução a partir de x-forwarded-host / host.
 * REGRA DE ISOLAMENTO SAAS:
 * - `source: "default"` SÓ é usado para localhost/IP, chamada sem header (null/undefined) ou domínio raiz explícito (`APP_BASE_DOMAIN` / `www.${APP_BASE_DOMAIN}`).
 * - Headers presentes porém vazios/malformados (ex.: "", "   ", ",", ":3000") falham fechado (`source: "custom_domain"`, `slug: null`).
 * - Domínios externos de 2 rótulos (ex.: camaratanque.org, unknownchamber.org), prefixo `www.`
 *   (ex.: www.camaratanque.pi.gov.br) ou fora de `APP_BASE_DOMAIN` retornam `source: "custom_domain"` e `slug: null`,
 *   jamais fazendo fallback silencioso para a Câmara padrão.
 */
export function resolveTenantFromHost(
  hostHeader: string | null | undefined
): TenantHostResolution {
  if (hostHeader == null) {
    return { slug: DEFAULT_CHAMBER_SLUG, source: "default", cleanHost: null };
  }

  const cleanHost = normalizeHostHeader(hostHeader);
  if (!cleanHost) {
    return { slug: null, source: "custom_domain", cleanHost: null };
  }

  if (isLocalOrIpHost(cleanHost)) {
    return { slug: DEFAULT_CHAMBER_SLUG, source: "default", cleanHost };
  }

  const baseDomain = normalizeBaseDomain(process.env.APP_BASE_DOMAIN);
  if (baseDomain) {
    if (cleanHost === baseDomain || cleanHost === `www.${baseDomain}`) {
      return { slug: DEFAULT_CHAMBER_SLUG, source: "default", cleanHost };
    }
    if (cleanHost.endsWith(`.${baseDomain}`)) {
      const sub = cleanHost.slice(0, -(baseDomain.length + 1));
      if (sub && !sub.includes(".") && isValidChamberSlug(sub)) {
        return { slug: sub, source: "subdomain", cleanHost };
      }
      return { slug: null, source: "custom_domain", cleanHost };
    }
    // Host externo fora do domínio base configurado: exige correspondência exata em customDomain
    return { slug: null, source: "custom_domain", cleanHost };
  }

  // Sem APP_BASE_DOMAIN configurado:
  // Ex.: angical-pi.camaradigital.gov.br -> subdomínio candidato (servidor confere customDomain primeiro).
  // Hosts de 2 rótulos (camaratanque.org, unknownchamber.org) ou iniciados com www. exigem customDomain.
  const parts = cleanHost.split(".");
  if (
    parts.length >= 3 &&
    parts.every((part) => part.length > 0) &&
    parts[0] !== "www" &&
    isValidChamberSlug(parts[0])
  ) {
    return { slug: parts[0], source: "subdomain", cleanHost };
  }

  return { slug: null, source: "custom_domain", cleanHost };
}

/**
 * Extrai o slug da Câmara a partir de x-forwarded-host / host (atrás do Caddy 2)
 * ou retorna `null` quando o host depende de resolução por customDomain no banco.
 */
export function resolveChamberSlugFromHost(hostHeader: string | null | undefined): string | null {
  return resolveTenantFromHost(hostHeader).slug;
}

/**
 * Valida no Middleware se a sessão autenticada pertence ao tenant da requisição atual,
 * suportando subdomínio, query local e domínios customizados (inclusive 2 rótulos e www.).
 */
export function doesSessionMatchHostTenant(params: {
  sessionRole: string;
  sessionChamberSlug: string;
  sessionChamberCustomDomain?: string | null;
  resolvedSlug: string | null;
  resolvedSource: ChamberResolutionSource;
  cleanHost: string | null;
}): boolean {
  if (params.sessionRole === "SUPER_ADMIN") {
    return true;
  }

  if (params.resolvedSlug !== null && params.sessionChamberSlug === params.resolvedSlug) {
    return true;
  }

  const normalizedCustomDomain = normalizeHostHeader(params.sessionChamberCustomDomain);
  return (
    (params.resolvedSource === "subdomain" || params.resolvedSource === "custom_domain") &&
    Boolean(normalizedCustomDomain) &&
    Boolean(params.cleanHost) &&
    normalizedCustomDomain === params.cleanHost
  );
}

/**
 * Extrai IP real do cliente respeitando proxy reverso Caddy 2 (x-real-ip / x-forwarded-for).
 * Prioriza `x-real-ip` (sobrescrito pelo proxy confiável com `{remote_host}`) e, no fallback
 * para `x-forwarded-for`, seleciona o último IP não-vazio (mais à direita) para mitigar spoofing.
 */
export function extractClientIp(headerGetter: Pick<Headers, "get">): string {
  const realIp = headerGetter.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwardedFor = headerGetter.get("x-forwarded-for");
  if (forwardedFor) {
    const ips = forwardedFor
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (ips.length > 0) {
      return ips[ips.length - 1];
    }
  }

  return "127.0.0.1";
}

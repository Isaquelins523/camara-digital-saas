import { headers } from "next/headers";
import { prisma } from "./prisma";
import type { Chamber, ChamberRegimentConfig } from "@prisma/client";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
  DEFAULT_CHAMBER_SLUG,
  doesSessionMatchHostTenant,
  extractClientIp,
  extractRequestHostHeader,
  isLocalOrIpHost,
  isValidChamberSlug,
  normalizeHostHeader,
  resolveChamberSlugFromHost,
  resolveTenantFromHost,
  type ChamberResolutionSource,
  type TenantHostResolution,
} from "./tenant-edge";

export {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
  DEFAULT_CHAMBER_SLUG,
  doesSessionMatchHostTenant,
  extractClientIp,
  extractRequestHostHeader,
  isValidChamberSlug,
  resolveChamberSlugFromHost,
  resolveTenantFromHost,
};
export type { ChamberResolutionSource, TenantHostResolution };

export type ChamberWithConfig = Chamber & {
  regimentConfig: ChamberRegimentConfig | null;
};

/**
 * Resolve uma Câmara ativa a partir de host (domínio customizado ou subdomínio) e/ou slug explícito.
 * REGRA DE ISOLAMENTO SAAS: quando um host específico ou slug explícito não corresponde a nenhuma
 * Câmara ativa, retorna `null` — NUNCA faz fallback silencioso para outra Câmara.
 */
export async function resolveChamberForRequest(options: {
  hostHeader?: string | null;
  explicitSlug?: string | null;
  source?: ChamberResolutionSource | null;
}): Promise<ChamberWithConfig | null> {
  if (!process.env.DATABASE_URL) {
    return null;
  }

  const cleanHost = normalizeHostHeader(options.hostHeader);
  const cleanExplicitSlug = options.explicitSlug?.trim().toLowerCase() || null;

  // 1. Se a origem for query (?chamber= ou overrideSlug), busca estritamente pelo slug informado
  if (options.source === "query") {
    if (!cleanExplicitSlug || !isValidChamberSlug(cleanExplicitSlug)) return null;
    return prisma.chamber.findFirst({
      where: { slug: cleanExplicitSlug, isActive: true },
      include: { regimentConfig: true },
    });
  }

  // 2. Se o host não é local/IP, tenta domínio customizado da Câmara primeiro
  //    (suporta domínios de 2 rótulos ex.: camaratanque.org, www.*, e domínios .gov.br)
  if (cleanHost && !isLocalOrIpHost(cleanHost)) {
    const byDomain = await prisma.chamber.findFirst({
      where: {
        customDomain: { equals: cleanHost, mode: "insensitive" },
        isActive: true,
      },
      include: { regimentConfig: true },
    });
    if (byDomain) return byDomain;
  }

  // 3. Se o host é custom_domain explícito e não correspondeu a nenhuma Câmara ativa, retorna null
  if (options.source === "custom_domain") {
    return null;
  }

  // 4. Se houve slug explícito (chamada programática ou subdomínio), busca estritamente por ele (sem fallback!)
  if (cleanExplicitSlug) {
    if (!isValidChamberSlug(cleanExplicitSlug)) return null;
    return prisma.chamber.findFirst({
      where: { slug: cleanExplicitSlug, isActive: true },
      include: { regimentConfig: true },
    });
  }

  // 5. Resolve via hostHeader (subdomínio ou fallback padrão SOMENTE em localhost/IP/APP_BASE_DOMAIN)
  const resolved = resolveTenantFromHost(options.hostHeader);
  if (!resolved.slug) {
    return null;
  }

  return prisma.chamber.findFirst({
    where: { slug: resolved.slug, isActive: true },
    include: { regimentConfig: true },
  });
}

/**
 * Resolve a Câmara ativa no servidor a partir dos headers da requisição (subdomínio, customDomain ou fallback padrão).
 */
export async function getCurrentChamber(overrideSlug?: string): Promise<ChamberWithConfig | null> {
  if (overrideSlug !== undefined) {
    return resolveChamberForRequest({ explicitSlug: overrideSlug, source: "query" });
  }

  let hostHeader: string | null = null;
  let headerSlug: string | null = null;
  let source: ChamberResolutionSource | null = null;

  try {
    const h = await headers();
    headerSlug = h.get(CHAMBER_SLUG_HEADER);
    hostHeader = h.get(CHAMBER_HOST_HEADER) || extractRequestHostHeader(h);
    const rawSource = h.get(CHAMBER_SOURCE_HEADER);
    if (
      rawSource === "query" ||
      rawSource === "subdomain" ||
      rawSource === "custom_domain" ||
      rawSource === "default"
    ) {
      source = rawSource;
    }
  } catch {
    // Chamada fora de contexto de request HTTP (ex.: script/teste)
    return resolveChamberForRequest({ explicitSlug: null, source: "default" });
  }

  return resolveChamberForRequest({
    hostHeader,
    explicitSlug: source === "default" || source === "custom_domain" ? null : headerSlug,
    source,
  });
}

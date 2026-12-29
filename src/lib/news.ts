/**
 * Utilitários compartilhados do módulo de Notícias e Comunicados (isomórfico).
 */

export const NEWS_CATEGORIES = [
  "Sessão",
  "Comissão",
  "Aviso",
  "Audiência Pública",
  "Institucional",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NEWS_MANAGER_ROLES = [
  "SUPER_ADMIN",
  "CHAMBER_ADMIN",
  "LEGISLATIVE_SECRETARY",
  "TRANSPARENCY_EDITOR",
] as const;

/**
 * Converte um título em slug limpo URL-safe em PT-BR (sem acentos, apenas [a-z0-9-]).
 */
export function slugifyNewsTitle(input: string): string {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);

  return normalized || "comunicado-oficial";
}

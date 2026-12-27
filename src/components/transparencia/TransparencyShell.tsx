import React from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { TRANSPARENCY_ROUTES } from "@/lib/pntp/catalog";

const QUICK_NAV_SLUGS = [
  "duodecimos",
  "despesas",
  "rgf",
  "licitacoes",
  "fiscais-contratos",
  "ordem-cronologica",
  "pessoal",
  "diarias",
  "esic",
  "ouvidoria",
  "vereadores",
  "projetos",
  "atas",
  "votacoes",
  "patrimonio",
  "frota",
];

export function TransparencyShell({
  breadcrumbs,
  currentSlug,
  children,
}: {
  breadcrumbs: BreadcrumbItem[];
  currentSlug?: string;
  children: React.ReactNode;
}) {
  const quickLinks = QUICK_NAV_SLUGS.map((slug) =>
    TRANSPARENCY_ROUTES.find((r) => r.slug === slug)
  ).filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumbs items={breadcrumbs} />

      {/* Barra de Busca Global + Atalhos das Dimensões */}
      <div className="mb-6 rounded-xl border border-line bg-surface-muted/50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form
            action="/transparencia/busca"
            method="GET"
            className="flex w-full max-w-xl items-center gap-2"
            role="search"
            aria-label="Busca global no Portal da Transparência"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                placeholder="Busca global (ex.: licitacoes, orcamento, vereadores)..."
                aria-label="Buscar em todo o Portal da Transparência"
                className="min-h-[44px] w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm text-ink placeholder:text-slate-400"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-legislative-700 px-4 text-sm font-bold text-white hover:bg-legislative-800"
            >
              Buscar
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/transparencia"
              className="min-h-[36px] inline-flex items-center rounded-lg border border-line bg-white px-3 py-1.5 font-semibold text-civic-900 hover:bg-civic-50"
            >
              Visão Geral PNTP
            </Link>
            <Link
              href="/mapa-do-site"
              className="min-h-[36px] inline-flex items-center rounded-lg border border-line bg-white px-3 py-1.5 font-semibold text-civic-900 hover:bg-civic-50"
            >
              Todas as 26 Consultas
            </Link>
          </div>
        </div>

        <nav aria-label="Atalhos do Portal da Transparência" className="mt-3 flex flex-wrap gap-1.5">
          {quickLinks.map((item) => {
            const active = item.slug === currentSlug;
            return (
              <Link
                key={item.slug}
                href={item.href}
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-civic-900 bg-civic-900 text-white"
                    : "border-line bg-white text-ink hover:bg-civic-50"
                }`}
              >
                {item.shortTitle}
              </Link>
            );
          })}
        </nav>
      </div>

      {children}
    </div>
  );
}

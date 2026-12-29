import React from "react";
import Link from "next/link";
import { Compass, LayoutGrid, Search } from "lucide-react";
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
  "carta-de-servicos",
  "faq",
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

      {/* Barra de Busca Global em destaque + Navegação horizontal rolável no mobile */}
      <div className="mb-6 rounded-2xl border border-line bg-surface-elevated p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            action="/transparencia/busca"
            method="GET"
            className="flex w-full max-w-2xl items-center gap-2"
            role="search"
            aria-label="Busca global no Portal da Transparência"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                placeholder="Busca global (ex.: licitações, orçamento, vereadores, atas)..."
                aria-label="Buscar em todo o Portal da Transparência"
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface pl-10 pr-3.5 text-sm text-ink placeholder:text-slate-400 transition-all focus:border-civic-600 focus:bg-white focus:ring-4 focus:ring-civic-600/15"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-legislative-700 px-4 text-sm font-bold text-white shadow-sm transition-all hover:bg-legislative-800 active:scale-[0.98]"
            >
              Buscar
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/transparencia"
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 font-semibold transition-colors ${
                !currentSlug
                  ? "border-civic-900 bg-civic-900 text-white"
                  : "border-line bg-surface text-civic-900 hover:bg-civic-50"
              }`}
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Visão Geral PNTP
            </Link>
            <Link
              href="/mapa-do-site"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 font-semibold text-civic-900 transition-colors hover:bg-civic-50"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Mapa de Consultas
            </Link>
          </div>
        </div>

        {/* Barra de Atalhos: scroll horizontal suave com fade no mobile, pills organizadas no desktop */}
        <div className="relative mt-4 border-t border-line/70 pt-3.5">
          <nav
            aria-label="Atalhos do Portal da Transparência"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 pr-6 md:flex-wrap md:overflow-visible md:pb-0 md:pr-0"
          >
            {quickLinks.map((item) => {
              const active = item.slug === currentSlug;
              return (
                <Link
                  key={item.slug}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? "border-civic-900 bg-civic-900 text-white shadow-sm"
                      : "border-line/90 bg-surface text-ink-muted hover:border-civic-300 hover:bg-civic-50 hover:text-civic-950"
                  }`}
                >
                  {active && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                      aria-hidden="true"
                    />
                  )}
                  {item.shortTitle}
                </Link>
              );
            })}
          </nav>
          <div
            className="pointer-events-none absolute bottom-0 right-0 top-3.5 w-8 bg-gradient-to-l from-white to-transparent md:hidden"
            aria-hidden="true"
          />
        </div>
      </div>

      {children}
    </div>
  );
}

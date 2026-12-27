import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { HISTORICAL_YEARS } from "@/lib/pntp/catalog";
import {
  searchTransparencyPortal,
  type SearchResultCategory,
} from "@/lib/pntp/search";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function BuscaGlobalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const qRaw = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const yearRaw = Array.isArray(sp.year) ? sp.year[0] : sp.year;
  const categoryRaw = Array.isArray(sp.category) ? sp.category[0] : sp.category;

  const query = (qRaw ?? "").trim();
  const yearNum = Number(yearRaw);
  const year = Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 2100 ? yearNum : null;
  const category = (categoryRaw?.trim() || null) as SearchResultCategory | null;

  const response = await searchTransparencyPortal({
    chamberId: chamber.id,
    query,
    year,
    category,
  });

  return (
    <TransparencyShell
      currentSlug="busca"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Busca Global (1.4)" },
      ]}
    >
      <div className="rounded-xl border border-line bg-surface-elevated p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="diamond">PNTP 1.4 — Busca Global</Badge>
          <Badge variant="green">Insensível a acentos, maiúsculas e plural</Badge>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
          Busca Global no Portal — {chamber.name}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Pesquise simultaneamente em proposições, leis, despesas, licitações, contratos,
          vereadores, atas, diárias, pessoal, patrimônio e frota.
        </p>

        <form method="GET" action="/transparencia/busca" className="mt-4 grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label htmlFor="busca-q" className="mb-1 block text-xs font-bold text-ink">
              Termo de pesquisa
            </label>
            <input
              id="busca-q"
              name="q"
              type="search"
              defaultValue={query}
              placeholder="Ex.: licitacoes, orcamento, vereadores, combustivel..."
              className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3.5 text-sm text-ink"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="busca-year" className="mb-1 block text-xs font-bold text-ink">
              Exercício
            </label>
            <select
              id="busca-year"
              name="year"
              defaultValue={year ? String(year) : ""}
              className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
            >
              <option value="">Todos</option>
              {HISTORICAL_YEARS.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="busca-cat" className="mb-1 block text-xs font-bold text-ink">
              Categoria
            </label>
            <select
              id="busca-cat"
              name="category"
              defaultValue={category ?? ""}
              className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
            >
              <option value="">Todas</option>
              <option value="PROPOSICAO">Proposições</option>
              <option value="ATO_LEGISLATIVO">Leis &amp; Atos</option>
              <option value="DESPESA">Despesas</option>
              <option value="LICITACAO">Licitações</option>
              <option value="CONTRATO">Contratos</option>
              <option value="VEREADOR">Vereadores</option>
              <option value="ATA">Atas</option>
              <option value="PATRIMONIO">Patrimônio</option>
              <option value="FROTA">Frota</option>
              <option value="DIARIA">Diárias</option>
              <option value="PESSOAL">Pessoal</option>
            </select>
          </div>

          <div className="flex items-end md:col-span-2">
            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-legislative-700 px-4 text-sm font-bold text-white hover:bg-legislative-800"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Pesquisar
            </button>
          </div>
        </form>
      </div>

      <div className="mt-6 space-y-3">
        <p className="text-sm font-semibold text-ink-muted">
          {response.total} resultado(s) encontrado(s)
          {query ? (
            <>
              {" "}
              para <strong className="text-ink">&ldquo;{query}&rdquo;</strong>
            </>
          ) : null}
        </p>

        {response.results.map((item) => (
          <Card key={item.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="navy">{item.categoryLabel}</Badge>
                  <Badge variant="diamond">PNTP {item.pntpCode}</Badge>
                  <span className="text-xs text-ink-muted">{item.dateLabel}</span>
                </div>
                <p className="font-bold text-civic-950">{item.title}</p>
                <p className="text-xs text-ink-muted">{item.subtitle}</p>
              </div>

              <Link
                href={item.href}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-civic-200 bg-civic-50 px-3 py-1.5 text-xs font-bold text-civic-900 hover:bg-civic-100"
              >
                Abrir Consulta
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </TransparencyShell>
  );
}

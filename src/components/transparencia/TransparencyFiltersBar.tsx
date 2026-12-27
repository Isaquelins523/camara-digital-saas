import React from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, FileText, Filter, RotateCcw, Search } from "lucide-react";
import { HISTORICAL_YEARS } from "@/lib/pntp/catalog";
import type { TransparencyFilterParams } from "@/lib/pntp/queries";

export interface ExtraSelectOption {
  value: string;
  label: string;
}

export interface ExtraFilterConfig {
  name: string;
  label: string;
  options: ExtraSelectOption[];
}

const FORMAT_STYLES: Record<
  "csv" | "xlsx" | "json" | "pdf",
  { label: string; style: string }
> = {
  csv: {
    label: "CSV",
    style: "border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100",
  },
  xlsx: {
    label: "XLSX",
    style: "border-sky-200 bg-sky-50/80 text-sky-900 hover:bg-sky-100",
  },
  json: {
    label: "JSON",
    style: "border-civic-200 bg-civic-50/80 text-civic-900 hover:bg-civic-100",
  },
  pdf: {
    label: "PDF",
    style: "border-amber-200 bg-amber-50/80 text-amber-950 hover:bg-amber-100",
  },
};

export function TransparencyFiltersBar({
  actionPath,
  dataset,
  filters,
  showYear = true,
  showMonth = false,
  showSearch = true,
  searchPlaceholder = "Pesquisar por palavra-chave, número ou nome...",
  extraSelects = [],
}: {
  actionPath: string;
  dataset?: string;
  filters: TransparencyFilterParams;
  showYear?: boolean;
  showMonth?: boolean;
  showSearch?: boolean;
  searchPlaceholder?: string;
  extraSelects?: ExtraFilterConfig[];
}) {
  const buildExportHref = (format: "csv" | "xlsx" | "json" | "pdf") => {
    const qs = new URLSearchParams();
    if (dataset) qs.set("dataset", dataset);
    qs.set("format", format);
    if (filters.year) qs.set("year", String(filters.year));
    if (filters.month) qs.set("month", String(filters.month));
    if (filters.q) qs.set("q", filters.q);
    if (filters.status) qs.set("status", filters.status);
    if (filters.bondType) qs.set("bondType", filters.bondType);
    if (filters.category) qs.set("category", filters.category);
    if (filters.condition) qs.set("condition", filters.condition);
    if (filters.modality) qs.set("modality", filters.modality);
    if (filters.type) qs.set("type", filters.type);
    if (filters.vehicleId) qs.set("vehicleId", filters.vehicleId);
    if (filters.committeeCode) qs.set("committeeCode", filters.committeeCode);
    return `/api/transparencia/export?${qs.toString()}`;
  };

  return (
    <div className="my-6 rounded-2xl border border-line bg-surface-elevated p-4 shadow-card sm:p-5">
      <form method="GET" action={actionPath} className="grid gap-3 md:grid-cols-12 md:items-end">
        {showYear && (
          <div className="md:col-span-2">
            <label htmlFor="filter-year" className="mb-1.5 block text-xs font-bold text-ink">
              Exercício (2023–2026)
            </label>
            <select
              id="filter-year"
              name="year"
              defaultValue={filters.year ? String(filters.year) : ""}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink transition-all focus:border-civic-600 focus:bg-white focus:ring-4 focus:ring-civic-600/15"
            >
              <option value="">Todos (2023–2026)</option>
              {HISTORICAL_YEARS.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        )}

        {showMonth && (
          <div className="md:col-span-2">
            <label htmlFor="filter-month" className="mb-1.5 block text-xs font-bold text-ink">
              Mês
            </label>
            <select
              id="filter-month"
              name="month"
              defaultValue={filters.month ? String(filters.month) : ""}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink transition-all focus:border-civic-600 focus:bg-white focus:ring-4 focus:ring-civic-600/15"
            >
              <option value="">Todos</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={String(m)}>
                  {String(m).padStart(2, "0")}
                </option>
              ))}
            </select>
          </div>
        )}

        {extraSelects.map((sel) => {
          const val = (filters as Record<string, unknown>)[sel.name];
          return (
            <div key={sel.name} className="md:col-span-2">
              <label
                htmlFor={`filter-${sel.name}`}
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                {sel.label}
              </label>
              <select
                id={`filter-${sel.name}`}
                name={sel.name}
                defaultValue={typeof val === "string" ? val : ""}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink transition-all focus:border-civic-600 focus:bg-white focus:ring-4 focus:ring-civic-600/15"
              >
                <option value="">Todos</option>
                {sel.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}

        {showSearch && (
          <div className="md:col-span-4">
            <label htmlFor="filter-q" className="mb-1.5 block text-xs font-bold text-ink">
              Filtro específico (insensível a acentos)
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="filter-q"
                name="q"
                type="search"
                defaultValue={filters.q ?? ""}
                placeholder={searchPlaceholder}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface pl-10 pr-3.5 text-sm text-ink placeholder:text-slate-400 transition-all focus:border-civic-600 focus:bg-white focus:ring-4 focus:ring-civic-600/15"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2 md:col-span-2">
          <button
            type="submit"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-civic-900 px-3.5 text-sm font-bold text-white shadow-sm transition-all hover:bg-civic-800 active:scale-[0.98]"
          >
            <Filter className="h-4 w-4" aria-hidden="true" />
            Filtrar
          </button>
          <Link
            href={actionPath}
            aria-label="Limpar filtros"
            title="Limpar filtros"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-muted px-3 text-sm font-semibold text-ink transition-colors hover:bg-slate-200"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </form>

      {dataset && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/80 pt-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
            <FileSpreadsheet className="h-4 w-4 text-civic-700" aria-hidden="true" />
            <span>Exportar dados abertos respeitando os filtros ativos (PNTP Item 4):</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["csv", "xlsx", "json", "pdf"] as const).map((fmt) => (
              <a
                key={fmt}
                href={buildExportHref(fmt)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold uppercase shadow-sm transition-all active:scale-[0.98] ${FORMAT_STYLES[fmt].style}`}
              >
                {fmt === "pdf" ? (
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {FORMAT_STYLES[fmt].label}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

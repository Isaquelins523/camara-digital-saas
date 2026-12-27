import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryRgf } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { TransparencyFiltersBar } from "@/components/transparencia/TransparencyFiltersBar";
import { NonOccurrenceBox } from "@/components/transparencia/NonOccurrenceBox";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function RgfPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryRgf(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="rgf"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Relatório de Gestão Fiscal — RGF (11.5)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["11.5"]}
        title="11.5 — Relatório de Gestão Fiscal (RGF) e Balanço Anual"
        subtitle="Demonstrativos fiscais da Câmara Municipal (LRF — limite máximo de 6% da RCL com pessoal)."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/rgf"
        dataset="rgf"
        filters={filters}
        searchPlaceholder="Buscar por período ou título..."
        extraSelects={[
          {
            name: "type",
            label: "Documento",
            options: [
              { value: "RGF", label: "RGF" },
              { value: "BALANCO_ANUAL", label: "Balanço Anual" },
              { value: "RELATORIO_GESTAO", label: "Relatório de Gestão" },
            ],
          },
        ]}
      />

      <DataTable caption="Relatórios de Gestão Fiscal (RGF) e Balanços da Câmara (2023–2026)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Tipo</TableHeaderCell>
            <TableHeaderCell>Exercício / Período</TableHeaderCell>
            <TableHeaderCell>Título e Resumo</TableHeaderCell>
            <TableHeaderCell>Despesa com Pessoal</TableHeaderCell>
            <TableHeaderCell>% da RCL</TableHeaderCell>
            <TableHeaderCell>Publicação Real</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                Nenhum demonstrativo fiscal localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Badge variant={r.type === "RGF" ? "diamond" : "navy"}>{labelPtBr(r.type)}</Badge>
                </TableCell>
                <TableCell>
                  <p className="font-bold">{r.year}</p>
                  <p className="text-xs text-ink-muted">{r.periodLabel}</p>
                </TableCell>
                <TableCell>
                  <p className="font-semibold text-ink">{r.title}</p>
                  <p className="mt-1 text-xs text-ink-muted">{r.summary}</p>
                </TableCell>
                <TableCell>
                  {r.totalPersonnelExpense ? formatCurrencyBRL(r.totalPersonnelExpense) : "—"}
                </TableCell>
                <TableCell>
                  {r.netCurrentRevenuePercent ? (
                    <Badge variant="green">{r.netCurrentRevenuePercent.toString()}%</Badge>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>{formatDateBR(r.publishedAt)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>

      <NonOccurrenceBox declarations={declarations} />
    </TransparencyShell>
  );
}

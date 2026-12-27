import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { parseTransparencyFilters, queryPca } from "@/lib/pntp/queries";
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

export default async function PcaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryPca(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="pca"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Plano de Contratações Anual — PCA (8.6)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["8.6"]}
        title="8.6 — Plano de Contratações Anual (PCA)"
        subtitle="Planejamento anual de contratações da Câmara Municipal (Lei 14.133/2021 — vedada não ocorrência quando há licitações/contratos)."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/pca"
        dataset="pca"
        filters={filters}
        searchPlaceholder="Buscar no Plano de Contratações Anual..."
      />

      <DataTable caption="Planos de Contratações Anuais da Câmara Municipal">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Exercício / Período</TableHeaderCell>
            <TableHeaderCell>Título</TableHeaderCell>
            <TableHeaderCell>Resumo do Planejamento</TableHeaderCell>
            <TableHeaderCell>Publicação Real</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">
                Nenhum Plano de Contratações Anual encontrado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Badge variant="navy">{r.year}</Badge>
                  <p className="mt-1 text-xs text-ink-muted">{r.periodLabel}</p>
                </TableCell>
                <TableCell className="font-bold text-ink">{r.title}</TableCell>
                <TableCell className="text-xs leading-relaxed">{r.summary}</TableCell>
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

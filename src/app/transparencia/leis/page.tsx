import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryLeis } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { TransparencyFiltersBar } from "@/components/transparencia/TransparencyFiltersBar";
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

export default async function LeisPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryLeis(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="leis"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Leis e Atos Infralegais (20.2)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.2"]}
        title="20.2 — Leis, Lei Orgânica, Regimento e Atos Infralegais"
        subtitle="Acervo normativo municipal atualizado automaticamente após sanção, promulgação e publicação."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/leis"
        dataset="leis"
        filters={filters}
        searchPlaceholder="Buscar por número, título ou texto da norma..."
        extraSelects={[
          {
            name: "type",
            label: "Tipo",
            options: [
              { value: "LEI_ORGANICA", label: "Lei Orgânica" },
              { value: "REGIMENTO_INTERNO", label: "Regimento Interno" },
              { value: "LEI_ORDINARIA", label: "Lei Ordinária" },
              { value: "LEI_COMPLEMENTAR", label: "Lei Complementar" },
              { value: "DECRETO_LEGISLATIVO", label: "Decreto Legislativo" },
              { value: "RESOLUCAO", label: "Resolução" },
              { value: "ATO_MESA", label: "Ato da Mesa" },
            ],
          },
        ]}
      />

      <DataTable caption="Leis e atos normativos da Câmara Municipal">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Tipo / Número</TableHeaderCell>
            <TableHeaderCell>Título e Ementa</TableHeaderCell>
            <TableHeaderCell>Publicação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={3} className="px-4 py-8 text-center text-ink-muted">
                Nenhum ato normativo encontrado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((a) => (
              <TableRow key={a.id}>
                <TableCell>
                  <Badge variant="navy">{labelPtBr(a.type)}</Badge>
                  <p className="mt-1 font-mono font-bold text-civic-950">
                    nº {a.number}/{a.year}
                  </p>
                </TableCell>
                <TableCell>
                  <p className="font-bold text-ink">{a.title}</p>
                  <p className="mt-1 text-xs text-ink-muted">{a.summary}</p>
                </TableCell>
                <TableCell>{formatDateBR(a.publishedAt)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>
    </TransparencyShell>
  );
}

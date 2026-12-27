import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelProcurementStatus, labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryLicitacoes } from "@/lib/pntp/queries";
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

export default async function LicitacoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryLicitacoes(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="licitacoes"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Licitações, Dispensas e Inexigibilidades (8.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["8.1"]}
        title="8.1 — Licitações, Dispensas e Inexigibilidades"
        subtitle="Processos de contratação da Câmara Municipal com objeto, vencedores, valores e despesas vinculadas."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/licitacoes"
        dataset="licitacoes"
        filters={filters}
        searchPlaceholder="Buscar por processo, objeto ou vencedor..."
        extraSelects={[
          {
            name: "modality",
            label: "Modalidade",
            options: [
              { value: "PREGAO_ELETRONICO", label: "Pregão Eletrônico" },
              { value: "DISPENSA", label: "Dispensa" },
              { value: "INEXIGIBILIDADE", label: "Inexigibilidade" },
              { value: "CONCORRENCIA", label: "Concorrência" },
              { value: "CONVITE", label: "Convite" },
            ],
          },
        ]}
      />

      <DataTable caption="Licitações, dispensas e inexigibilidades da Câmara Municipal">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Processo / Modalidade</TableHeaderCell>
            <TableHeaderCell>Objeto</TableHeaderCell>
            <TableHeaderCell>Vencedor</TableHeaderCell>
            <TableHeaderCell>Estimado / Homologado</TableHeaderCell>
            <TableHeaderCell>Vínculos (4.3)</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                Nenhum processo licitatório localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <p className="font-mono font-bold text-civic-950">{p.processNumber}</p>
                  <Badge variant="navy" className="mt-1">
                    {labelPtBr(p.modality)}
                  </Badge>
                  <p className="mt-1 text-xs text-ink-muted">Publicado: {formatDateBR(p.publishedAt)}</p>
                </TableCell>
                <TableCell className="text-xs leading-relaxed">{p.object}</TableCell>
                <TableCell>
                  <p className="font-semibold text-ink">{p.winnerName ?? "Em julgamento"}</p>
                  <p className="text-xs text-ink-muted">{p.winnerDocumentMasked ?? "—"}</p>
                </TableCell>
                <TableCell className="text-xs">
                  <p>Est.: {formatCurrencyBRL(p.estimatedValue)}</p>
                  <p className="font-bold text-legislative-800">
                    Hom.: {p.awardedValue ? formatCurrencyBRL(p.awardedValue) : "—"}
                  </p>
                </TableCell>
                <TableCell className="text-xs">
                  <Link
                    href={`/transparencia/despesas?q=${encodeURIComponent(p.processNumber)}`}
                    className="font-semibold text-civic-800 hover:underline"
                  >
                    {p._count.expenses} empenho(s)
                  </Link>
                  <p className="text-ink-muted">{p._count.contracts} contrato(s)</p>
                </TableCell>
                <TableCell>
                  <Badge variant={p.status === "HOMOLOGATED" || p.status === "CONCLUDED" ? "green" : "yellow"}>
                    {labelProcurementStatus(p.status)}
                  </Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>

      <NonOccurrenceBox declarations={declarations} />
    </TransparencyShell>
  );
}

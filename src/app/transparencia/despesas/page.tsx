import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryDespesas } from "@/lib/pntp/queries";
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

export default async function DespesasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryDespesas(chamber.id, filters);

  const totalEmpenhado = rows.reduce((acc, e) => acc + Number(e.empenhadoAmount.toString()), 0);
  const totalPago = rows.reduce((acc, e) => acc + Number(e.pagoAmount.toString()), 0);

  return (
    <TransparencyShell
      currentSlug="despesas"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Despesas Públicas (4.1–4.3)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["4.1", "4.2", "4.3"]}
        title="4.1–4.3 — Despesas, Classificação Orçamentária e Vínculo à Licitação"
        subtitle="Empenhos, liquidações, pagamentos, função/subfunção/programa/elemento e vínculo direto ao processo licitatório."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/despesas"
        dataset="despesas"
        filters={filters}
        showMonth
        searchPlaceholder="Buscar por empenho, credor, elemento ou licitação..."
        extraSelects={[
          {
            name: "status",
            label: "Situação",
            options: [
              { value: "EMPENHADO", label: "Empenhado" },
              { value: "LIQUIDADO", label: "Liquidado" },
              { value: "PAGO", label: "Pago" },
              { value: "ANULADO", label: "Anulado" },
            ],
          },
        ]}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Total Empenhado</p>
          <p className="mt-1 text-lg font-extrabold text-civic-950">
            {formatCurrencyBRL(totalEmpenhado)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Total Pago</p>
          <p className="mt-1 text-lg font-extrabold text-legislative-800">
            {formatCurrencyBRL(totalPago)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Empenhos Encontrados</p>
          <p className="mt-1 text-lg font-extrabold text-ink">{rows.length}</p>
        </div>
      </div>

      <DataTable caption="Tabela de despesas da Câmara Municipal com classificação completa e licitação de origem">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Empenho (4.1)</TableHeaderCell>
            <TableHeaderCell>Credor</TableHeaderCell>
            <TableHeaderCell>Classificação Orçamentária (4.2)</TableHeaderCell>
            <TableHeaderCell>Licitação de Origem (4.3)</TableHeaderCell>
            <TableHeaderCell>Empenhado / Liquidado / Pago</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                Nenhuma despesa localizada para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((e) => (
              <TableRow key={e.id}>
                <TableCell>
                  <p className="font-mono font-bold text-civic-900">{e.empenhoNumber}</p>
                  <p className="text-xs text-ink-muted">{formatDateBR(e.empenhoDate)}</p>
                </TableCell>
                <TableCell>
                  <p className="font-semibold text-ink">{e.creditorName}</p>
                  <p className="text-xs text-ink-muted">{e.creditorDocumentMasked}</p>
                  <p className="mt-1 text-xs text-ink-muted">{e.description}</p>
                </TableCell>
                <TableCell className="text-xs">
                  <p className="font-medium text-ink">
                    {e.budgetFunction} • {e.budgetSubfunction}
                  </p>
                  <p className="text-ink-muted">
                    {e.budgetProgram} • {e.budgetAction}
                  </p>
                  <p className="text-ink-muted">
                    {e.expenseElement} ({e.fundingSource})
                  </p>
                </TableCell>
                <TableCell>
                  {e.procurement ? (
                    <Link
                      href={`/transparencia/licitacoes?year=${e.procurement.year}&q=${encodeURIComponent(
                        e.procurement.processNumber
                      )}`}
                    >
                      <Badge variant="navy" className="hover:bg-civic-200">
                        {e.procurement.processNumber} ({labelPtBr(e.procurement.modality)})
                      </Badge>
                    </Link>
                  ) : (
                    <Badge variant="red">Sem vínculo licitatório</Badge>
                  )}
                  {e.contract && (
                    <p className="mt-1 text-xs text-ink-muted">
                      Contrato: {e.contract.contractNumber}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-xs">
                  <p>Emp.: {formatCurrencyBRL(e.empenhadoAmount)}</p>
                  <p>Liq.: {formatCurrencyBRL(e.liquidadoAmount)}</p>
                  <p className="font-bold text-legislative-800">
                    Pago: {formatCurrencyBRL(e.pagoAmount)}
                  </p>
                </TableCell>
                <TableCell>
                  <Badge variant={e.status === "PAGO" ? "green" : "yellow"}>{labelPtBr(e.status)}</Badge>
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

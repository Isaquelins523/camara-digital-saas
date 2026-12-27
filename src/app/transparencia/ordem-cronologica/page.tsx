import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryOrdemCronologica } from "@/lib/pntp/queries";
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

export default async function OrdemCronologicaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryOrdemCronologica(
    chamber.id,
    filters
  );

  return (
    <TransparencyShell
      currentSlug="ordem-cronologica"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Ordem Cronológica de Pagamentos (9.4)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["9.4"]}
        title="9.4 — Ordem Cronológica de Pagamentos"
        subtitle="Sequência cronológica de exigibilidade das obrigações contratuais (Lei 14.133/2021 Art. 141)."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/ordem-cronologica"
        dataset="ordem-cronologica"
        filters={filters}
        showMonth
        searchPlaceholder="Buscar por empenho, credor ou contrato..."
      />

      <DataTable caption="Ordem cronológica de liquidações e pagamentos">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Ordem</TableHeaderCell>
            <TableHeaderCell>Empenho</TableHeaderCell>
            <TableHeaderCell>Credor</TableHeaderCell>
            <TableHeaderCell>Data Liquidação</TableHeaderCell>
            <TableHeaderCell>Data Pagamento</TableHeaderCell>
            <TableHeaderCell>Valor Pago</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={7} className="px-4 py-8 text-center text-ink-muted">
                Nenhum pagamento registrado para os filtros informados.
              </td>
            </TableRow>
          ) : (
            rows.map((e, idx) => (
              <TableRow key={e.id}>
                <TableCell className="font-mono font-extrabold text-civic-950">
                  #{e.chronologicalOrder ?? idx + 1}
                </TableCell>
                <TableCell>
                  <p className="font-mono font-bold">{e.empenhoNumber}</p>
                  <p className="text-xs text-ink-muted">{e.year}</p>
                </TableCell>
                <TableCell>
                  <p className="font-semibold">{e.creditorName}</p>
                  <p className="text-xs text-ink-muted">{e.description}</p>
                </TableCell>
                <TableCell>{formatDateBR(e.liquidationDate)}</TableCell>
                <TableCell>{formatDateBR(e.paymentDate)}</TableCell>
                <TableCell className="font-bold text-legislative-800">
                  {formatCurrencyBRL(e.pagoAmount)}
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

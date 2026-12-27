import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { parseTransparencyFilters, queryDuodecimos } from "@/lib/pntp/queries";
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

export default async function DuodecimosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryDuodecimos(chamber.id, filters);

  const totalExpected = rows.reduce((acc, r) => acc + Number(r.expectedAmount.toString()), 0);
  const totalReceived = rows.reduce((acc, r) => acc + Number(r.receivedAmount.toString()), 0);

  return (
    <TransparencyShell
      currentSlug="duodecimos"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Duodécimos Recebidos (3.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["3.1"]}
        title="3.1 — Receitas / Duodécimos Recebidos"
        subtitle={`Repasses constitucionais recebidos pela ${chamber.name} (LOM Art. 90 — até o dia 20 de cada mês).`}
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/duodecimos"
        dataset="duodecimos"
        filters={filters}
        showMonth
        searchPlaceholder="Buscar por documento TED ou competência..."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Total Previsto (Filtro)</p>
          <p className="mt-1 text-lg font-extrabold text-civic-950">
            {formatCurrencyBRL(totalExpected)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Total Recebido (Filtro)</p>
          <p className="mt-1 text-lg font-extrabold text-legislative-800">
            {formatCurrencyBRL(totalReceived)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Competências Listadas</p>
          <p className="mt-1 text-lg font-extrabold text-ink">{rows.length}</p>
        </div>
      </div>

      <DataTable caption="Tabela estruturada de duodécimos recebidos (2023–2026)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Competência</TableHeaderCell>
            <TableHeaderCell>Valor Previsto</TableHeaderCell>
            <TableHeaderCell>Valor Recebido</TableHeaderCell>
            <TableHeaderCell>Data Prevista</TableHeaderCell>
            <TableHeaderCell>Data Efetiva</TableHeaderCell>
            <TableHeaderCell>Documento</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={7} className="px-4 py-8 text-center text-ink-muted">
                Nenhum registro encontrado para os filtros selecionados.
              </td>
            </TableRow>
          ) : (
            rows.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="font-bold">
                  {String(d.month).padStart(2, "0")}/{d.year}
                </TableCell>
                <TableCell>{formatCurrencyBRL(d.expectedAmount)}</TableCell>
                <TableCell className="font-bold text-legislative-800">
                  {formatCurrencyBRL(d.receivedAmount)}
                </TableCell>
                <TableCell>{formatDateBR(d.expectedDate)}</TableCell>
                <TableCell>{formatDateBR(d.receivedDate)}</TableCell>
                <TableCell className="font-mono text-xs">{d.transferDocument ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={d.receivedDate ? "green" : "yellow"}>
                    {d.receivedDate ? "RECEBIDO" : "AGUARDANDO"}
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

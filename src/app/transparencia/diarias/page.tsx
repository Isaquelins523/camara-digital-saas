import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { parseTransparencyFilters, queryDiarias } from "@/lib/pntp/queries";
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

export const dynamic = "force-dynamic";

export default async function DiariasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryDiarias(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="diarias"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Diárias e Passagens (5.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["5.1"]}
        title="5.1 — Diárias e Passagens Concedidas"
        subtitle="Relação nominal de diárias pagas a vereadores e servidores com destino, período e finalidade."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/diarias"
        dataset="diarias"
        filters={filters}
        showMonth
        searchPlaceholder="Buscar por beneficiário, destino ou portaria..."
      />

      <DataTable caption="Relação de diárias concedidas pela Câmara Municipal">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Beneficiário / Cargo</TableHeaderCell>
            <TableHeaderCell>Destino e Finalidade</TableHeaderCell>
            <TableHeaderCell>Período (Dias)</TableHeaderCell>
            <TableHeaderCell>Ato Concessivo</TableHeaderCell>
            <TableHeaderCell>Valor (R$)</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhuma diária registrada para os filtros informados.
              </td>
            </TableRow>
          ) : (
            rows.map((d) => (
              <TableRow key={d.id}>
                <TableCell>
                  <p className="font-bold text-ink">{d.beneficiaryName}</p>
                  <p className="text-xs text-ink-muted">{d.roleTitle}</p>
                </TableCell>
                <TableCell>
                  <p className="font-semibold text-civic-950">{d.destination}</p>
                  <p className="mt-1 text-xs text-ink-muted">{d.purpose}</p>
                </TableCell>
                <TableCell className="text-xs">
                  {formatDateBR(d.departureDate)} a {formatDateBR(d.returnDate)} ({d.daysCount}d)
                </TableCell>
                <TableCell className="font-mono text-xs">{d.grantActNumber}</TableCell>
                <TableCell className="font-bold text-legislative-800">
                  {formatCurrencyBRL(d.amount)}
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

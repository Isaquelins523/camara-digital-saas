import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelContractStatus } from "@/lib/labels";
import { parseTransparencyFilters, queryFiscaisContratos } from "@/lib/pntp/queries";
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

export default async function FiscaisContratosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryFiscaisContratos(
    chamber.id,
    filters
  );

  return (
    <TransparencyShell
      currentSlug="fiscais-contratos"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Fiscais de Contrato (9.3)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["9.3"]}
        title="9.3 — Lista Dedicada de Fiscais de Contrato"
        subtitle="Servidores formalmente designados como fiscais para cada contrato administrativo da Câmara."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/fiscais-contratos"
        dataset="fiscais"
        filters={filters}
        searchPlaceholder="Buscar por contrato, fiscal, portaria ou fornecedor..."
        extraSelects={[
          {
            name: "status",
            label: "Situação",
            options: [
              { value: "ACTIVE", label: "Vigente" },
              { value: "EXPIRED", label: "Encerrado" },
              { value: "TERMINATED", label: "Rescindido" },
              { value: "ADDENDUM", label: "Aditivado" },
            ],
          },
        ]}
      />

      <DataTable caption="Lista dedicada de fiscais de contrato designados (PNTP 9.3)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Contrato / Licitação</TableHeaderCell>
            <TableHeaderCell>Contratado e Objeto</TableHeaderCell>
            <TableHeaderCell>Fiscal Designado (9.3)</TableHeaderCell>
            <TableHeaderCell>Vigência e Valor</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhum contrato localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((ct) => (
              <TableRow key={ct.id}>
                <TableCell>
                  <p className="font-mono font-bold text-civic-950">{ct.contractNumber}</p>
                  {ct.procurement && (
                    <p className="text-xs text-ink-muted">{ct.procurement.processNumber}</p>
                  )}
                </TableCell>
                <TableCell>
                  <p className="font-semibold text-ink">{ct.supplierName}</p>
                  <p className="text-xs text-ink-muted">{ct.supplierDocumentMasked}</p>
                  <p className="mt-1 text-xs text-ink-muted">{ct.object}</p>
                </TableCell>
                <TableCell>
                  <p className="font-bold text-legislative-800">{ct.fiscalName}</p>
                  <p className="text-xs text-ink-muted">{ct.fiscalRole}</p>
                  <Badge variant="diamond" className="mt-1">
                    {ct.fiscalAppointmentAct}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs">
                  <p>
                    {formatDateBR(ct.startDate)} a {formatDateBR(ct.endDate)}
                  </p>
                  <p className="mt-1 font-bold text-ink">{formatCurrencyBRL(ct.totalValue)}</p>
                </TableCell>
                <TableCell>
                  <Badge variant={ct.status === "ACTIVE" ? "green" : "slate"}>{labelContractStatus(ct.status)}</Badge>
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

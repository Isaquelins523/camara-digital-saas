import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryPessoal } from "@/lib/pntp/queries";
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

export default async function PessoalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt, declarations } = await queryPessoal(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="pessoal"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Folha de Pagamento / Pessoal (6.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["6.1"]}
        title="6.1 — Folha de Pagamento e Quadro de Pessoal"
        subtitle="Remuneração nominal de vereadores, efetivos, comissionados, estagiários e terceirizados com CPF mascarado (LGPD)."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/pessoal"
        dataset="pessoal"
        filters={filters}
        showMonth
        searchPlaceholder="Buscar por nome, cargo ou lotação..."
        extraSelects={[
          {
            name: "bondType",
            label: "Vínculo",
            options: [
              { value: "VEREADOR", label: "Vereador" },
              { value: "EFETIVO", label: "Efetivo" },
              { value: "COMISSIONADO", label: "Comissionado" },
              { value: "ESTAGIARIO", label: "Estagiário" },
              { value: "TERCEIRIZADO", label: "Terceirizado" },
            ],
          },
        ]}
      />

      <DataTable caption="Folha de pagamento da Câmara Municipal com proteção LGPD">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Competência</TableHeaderCell>
            <TableHeaderCell>Servidor / Parlamentar</TableHeaderCell>
            <TableHeaderCell>Cargo / Lotação</TableHeaderCell>
            <TableHeaderCell>Vínculo</TableHeaderCell>
            <TableHeaderCell>Bruto</TableHeaderCell>
            <TableHeaderCell>Descontos</TableHeaderCell>
            <TableHeaderCell>Líquido</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={7} className="px-4 py-8 text-center text-ink-muted">
                Nenhum registro de folha localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-mono text-xs font-bold">
                  {String(p.month).padStart(2, "0")}/{p.year}
                </TableCell>
                <TableCell>
                  <p className="font-bold text-ink">{p.employeeName}</p>
                  <p className="font-mono text-xs text-ink-muted">{p.cpfMasked}</p>
                </TableCell>
                <TableCell>
                  <p className="text-sm">{p.roleTitle}</p>
                  <p className="text-xs text-ink-muted">{p.department}</p>
                </TableCell>
                <TableCell>
                  <Badge variant="navy">{labelPtBr(p.bondType)}</Badge>
                </TableCell>
                <TableCell>{formatCurrencyBRL(p.grossSalary)}</TableCell>
                <TableCell className="text-ink-muted">{formatCurrencyBRL(p.deductions)}</TableCell>
                <TableCell className="font-bold text-legislative-800">
                  {formatCurrencyBRL(p.netSalary)}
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

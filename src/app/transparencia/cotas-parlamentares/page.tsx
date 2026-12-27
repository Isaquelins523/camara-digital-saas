import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { parseTransparencyFilters, queryCotasParlamentares } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { TransparencyFiltersBar } from "@/components/transparencia/TransparencyFiltersBar";
import { NonOccurrenceBox } from "@/components/transparencia/NonOccurrenceBox";
import {
  DataTable,
  TableBody,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

export const dynamic = "force-dynamic";

export default async function CotasParlamentaresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { declarations, lastRealUpdatedAt } = await queryCotasParlamentares(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="cotas-parlamentares"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Cotas Parlamentares (20.10)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.10"]}
        title="20.10 — Cotas Parlamentares / Verba Indenizatória"
        subtitle="Prestação de contas de verba indenizatória ou Declaração Formal de Não Ocorrência (componente institucional separado)."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/cotas-parlamentares"
        dataset="cotas-parlamentares"
        filters={filters}
        showSearch={false}
      />

      <DataTable caption="Registros de verba indenizatória parlamentar (PNTP 20.10)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Vereador(a)</TableHeaderCell>
            <TableHeaderCell>Competência</TableHeaderCell>
            <TableHeaderCell>Natureza da Despesa</TableHeaderCell>
            <TableHeaderCell>Valor (R$)</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
              Sem lançamentos de cota parlamentar / verba indenizatória — consulte a Declaração
              Formal de Não Ocorrência abaixo (PNTP 2026).
            </td>
          </TableRow>
        </TableBody>
      </DataTable>

      <NonOccurrenceBox
        declarations={declarations}
        title="Declaração Formal de Não Ocorrência — Cotas Parlamentares (20.10)"
      />

      {declarations.length > 0 && (
        <p className="mt-2 text-xs text-ink-muted">
          Última declaração formal registrada em {formatDateBR(declarations[0]?.declaredAt)}.
        </p>
      )}
    </TransparencyShell>
  );
}

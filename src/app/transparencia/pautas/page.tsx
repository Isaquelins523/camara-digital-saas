import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateTimeBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryPautas } from "@/lib/pntp/queries";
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

export default async function PautasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryPautas(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="pautas"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Pautas do Plenário (20.4)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.4"]}
        title="20.4 — Pauta das Sessões do Plenário"
        subtitle="Ordem do Dia das sessões legislativas com matérias pautadas, turnos de discussão e quórum exigido."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/pautas"
        dataset="pautas"
        filters={filters}
        searchPlaceholder="Buscar por sessão, protocolo ou ementa..."
      />

      <DataTable caption="Pautas das sessões do Plenário (PNTP 20.4)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Sessão / Data</TableHeaderCell>
            <TableHeaderCell>Ordem</TableHeaderCell>
            <TableHeaderCell>Proposição</TableHeaderCell>
            <TableHeaderCell>Discussão / Quórum</TableHeaderCell>
            <TableHeaderCell>Resultado</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhum item de pauta localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <p className="font-bold text-civic-950">{item.session.title}</p>
                  <p className="text-xs text-ink-muted">
                    {formatDateTimeBR(item.session.scheduledAt)}
                  </p>
                </TableCell>
                <TableCell className="font-mono font-bold">#{item.orderIndex}</TableCell>
                <TableCell>
                  <p className="font-mono font-bold text-civic-800">
                    {item.proposition.protocolNumber}
                  </p>
                  <p className="text-xs text-ink-muted">{item.proposition.summary}</p>
                </TableCell>
                <TableCell className="text-xs">
                  <p>{labelPtBr(item.discussionType)}</p>
                  <p className="text-ink-muted">
                    {item.turnNumber}º Turno • {labelPtBr(item.quorumType)}
                  </p>
                </TableCell>
                <TableCell>
                  <Badge variant={item.result === "APPROVED" ? "green" : "navy"}>
                    {labelPtBr(item.result ?? item.votingStatus)}
                  </Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>
    </TransparencyShell>
  );
}

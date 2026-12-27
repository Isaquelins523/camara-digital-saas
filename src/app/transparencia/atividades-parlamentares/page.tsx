import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { parseTransparencyFilters, queryAtividadesParlamentares } from "@/lib/pntp/queries";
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

export default async function AtividadesParlamentaresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryAtividadesParlamentares(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="atividades-parlamentares"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Atividades Parlamentares (20.11)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.11"]}
        title="20.11 — Relatório de Atividades Parlamentares por Vereador"
        subtitle="Indicadores gerados automaticamente a partir das proposições protocoladas, presenças em sessão e votações nominais."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/atividades-parlamentares"
        dataset="atividades-parlamentares"
        filters={filters}
        searchPlaceholder="Filtrar por nome do vereador ou partido..."
      />

      <DataTable caption="Relatório consolidado de atividades parlamentares por vereador (PNTP 20.11)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Vereador(a)</TableHeaderCell>
            <TableHeaderCell>Partido</TableHeaderCell>
            <TableHeaderCell>Proposições</TableHeaderCell>
            <TableHeaderCell>Presenças</TableHeaderCell>
            <TableHeaderCell>Faltas Just. / Faltas</TableHeaderCell>
            <TableHeaderCell>Votos em Plenário</TableHeaderCell>
            <TableHeaderCell>Votos em Comissões</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-bold text-civic-950">{r.parliamentaryName}</TableCell>
              <TableCell>
                <Badge variant="navy">{r.party}</Badge>
              </TableCell>
              <TableCell className="font-bold">{r.propositionsAuthored}</TableCell>
              <TableCell className="font-bold text-emerald-800">{r.sessionsPresent}</TableCell>
              <TableCell className="text-xs text-ink-muted">
                {r.sessionsJustified} / {r.sessionsAbsent}
              </TableCell>
              <TableCell className="font-bold">{r.plenaryVotesCount}</TableCell>
              <TableCell className="font-bold">{r.committeeVotesCount}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </DataTable>
    </TransparencyShell>
  );
}

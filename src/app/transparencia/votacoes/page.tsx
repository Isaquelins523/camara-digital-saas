import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryVotacoes } from "@/lib/pntp/queries";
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

export default async function VotacoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryVotacoes(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="votacoes"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Votações Nominais (20.7)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.7"]}
        title="20.7 — Lista de Votações Nominais em Plenário"
        subtitle="Registro individual e auditável do voto de cada vereador em todas as matérias deliberadas."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/votacoes"
        dataset="votacoes"
        filters={filters}
        searchPlaceholder="Buscar por vereador, proposição ou sessão..."
        extraSelects={[
          {
            name: "status",
            label: "Resultado",
            options: [
              { value: "APPROVED", label: "Aprovado" },
              { value: "REJECTED", label: "Rejeitado" },
              { value: "TIED", label: "Empatado" },
            ],
          },
        ]}
      />

      <DataTable caption="Votações nominais em Plenário (PNTP 20.7)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Sessão / Data</TableHeaderCell>
            <TableHeaderCell>Proposição</TableHeaderCell>
            <TableHeaderCell>Vereador(a)</TableHeaderCell>
            <TableHeaderCell>Voto Nominal</TableHeaderCell>
            <TableHeaderCell>Resultado da Matéria</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhuma votação nominal encontrada para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="text-xs">
                  <p className="font-bold text-ink">{v.agendaItem.session.title}</p>
                  <p className="text-ink-muted">{formatDateBR(v.votedAt)}</p>
                </TableCell>
                <TableCell className="text-xs">
                  <p className="font-mono font-bold text-civic-950">
                    {v.agendaItem.proposition.protocolNumber}
                  </p>
                  <p className="text-ink-muted">{v.agendaItem.proposition.summary}</p>
                </TableCell>
                <TableCell>
                  <p className="font-semibold text-ink">{v.councilor.parliamentaryName}</p>
                  <p className="text-xs text-ink-muted">{v.councilor.party}</p>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      v.vote === "YES" ? "green" : v.vote === "NO" ? "red" : "yellow"
                    }
                  >
                    {labelPtBr(v.vote)}
                    {v.isPresidentCastingVote ? " (Minerva)" : ""}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={v.agendaItem.result === "APPROVED" ? "green" : "slate"}>
                    {labelPtBr(v.agendaItem.result)}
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

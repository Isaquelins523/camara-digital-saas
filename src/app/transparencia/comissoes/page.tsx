import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { labelCommitteeMemberRole, labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryComissoes } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { TransparencyFiltersBar } from "@/components/transparencia/TransparencyFiltersBar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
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

export default async function ComissoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { committees, reviews, lastRealUpdatedAt } = await queryComissoes(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="comissoes"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Comissões Permanentes (20.5)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.5"]}
        title="20.5 — Pauta e Pareceres das Comissões Permanentes"
        subtitle="Composição das comissões, relatores designados, votos individuais e pareceres emitidos."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {committees.map((c) => (
          <Card key={c.id}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="navy">{c.code}</Badge>
                {c.isMandatoryFirst && <Badge variant="green">1ª Obrigatória</Badge>}
              </div>
              <CardTitle className="mt-2 text-sm">{c.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 pt-3 text-xs">
              {c.members.map((m) => (
                <p key={m.id} className="text-ink-muted">
                  <strong className="text-ink">{m.councilor.parliamentaryName}</strong> ({labelCommitteeMemberRole(m.role)})
                </p>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>

      <TransparencyFiltersBar
        actionPath="/transparencia/comissoes"
        dataset="comissoes"
        filters={filters}
        searchPlaceholder="Buscar por matéria, relator ou parecer..."
        extraSelects={[
          {
            name: "committeeCode",
            label: "Comissão",
            options: committees.map((c) => ({ value: c.code, label: c.code })),
          },
        ]}
      />

      <DataTable caption="Pareceres e tramitação nas comissões permanentes">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Comissão</TableHeaderCell>
            <TableHeaderCell>Proposição</TableHeaderCell>
            <TableHeaderCell>Relator(a)</TableHeaderCell>
            <TableHeaderCell>Votos dos Membros</TableHeaderCell>
            <TableHeaderCell>Prazo / Status</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {reviews.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhum parecer localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            reviews.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Badge variant="navy">{r.committee.code}</Badge>
                  <p className="mt-1 text-xs text-ink-muted">{r.committee.name}</p>
                </TableCell>
                <TableCell className="text-xs">
                  <p className="font-mono font-bold text-civic-950">
                    {r.proposition.protocolNumber}
                  </p>
                  <p className="text-ink-muted">{r.proposition.summary}</p>
                </TableCell>
                <TableCell className="text-xs font-semibold">
                  {r.rapporteur?.parliamentaryName ?? "—"}
                </TableCell>
                <TableCell className="text-xs">
                  {r.memberVotes.length === 0 ? (
                    <span className="text-ink-muted">Aguardando votação</span>
                  ) : (
                    r.memberVotes.map((mv) => (
                      <p key={mv.id}>
                        <strong>{mv.councilor.parliamentaryName}</strong>: {labelPtBr(mv.vote)}
                      </p>
                    ))
                  )}
                </TableCell>
                <TableCell className="text-xs">
                  <Badge variant={r.status === "CONCLUDED" ? "green" : "yellow"}>
                    {labelPtBr(r.opinionResult ?? r.status)}
                  </Badge>
                  <p className="mt-1 text-ink-muted">Prazo: {formatDateBR(r.deadlineAt)}</p>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>
    </TransparencyShell>
  );
}

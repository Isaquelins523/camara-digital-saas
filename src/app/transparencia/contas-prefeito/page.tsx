import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryContasPrefeito } from "@/lib/pntp/queries";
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

export default async function ContasPrefeitoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { acts, reports, propositions, lastRealUpdatedAt, declarations } =
    await queryContasPrefeito(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="contas-prefeito"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Julgamento das Contas do Prefeito (20.8)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.8"]}
        title="20.8 — Julgamento das Contas do Prefeito"
        subtitle="Decretos Legislativos de julgamento das Contas de Governo, Pareceres Prévios do TCE e proposições correlatas (LOM Art. 63 §9º)."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/contas-prefeito"
        dataset="contas-prefeito"
        filters={filters}
        searchPlaceholder="Buscar por exercício, decreto ou parecer TCE..."
      />

      <DataTable caption="Julgamento das contas do Prefeito pela Câmara Municipal (PNTP 20.8)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Instrumento</TableHeaderCell>
            <TableHeaderCell>Ano</TableHeaderCell>
            <TableHeaderCell>Título e Síntese</TableHeaderCell>
            <TableHeaderCell>Situação / Publicação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {acts.length === 0 && reports.length === 0 && propositions.length === 0 ? (
            <TableRow>
              <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">
                Nenhum julgamento de contas localizado para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            <>
              {acts.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <Badge variant="green">Decreto Legislativo</Badge>
                    <p className="mt-1 font-mono font-bold">
                      nº {a.number}/{a.year}
                    </p>
                  </TableCell>
                  <TableCell className="font-bold">{a.year}</TableCell>
                  <TableCell>
                    <p className="font-bold text-ink">{a.title}</p>
                    <p className="mt-1 text-xs text-ink-muted">{a.summary}</p>
                  </TableCell>
                  <TableCell>{formatDateBR(a.publishedAt)}</TableCell>
                </TableRow>
              ))}
              {propositions.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Badge variant="navy">Tramitação TCE</Badge>
                    <p className="mt-1 font-mono font-bold">{p.protocolNumber}</p>
                  </TableCell>
                  <TableCell className="font-bold">{p.year}</TableCell>
                  <TableCell>
                    <p className="font-semibold text-ink">{p.summary}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="yellow">{labelPtBr(p.status)}</Badge>
                    <p className="mt-1 text-xs text-ink-muted">{formatDateBR(p.protocolledAt)}</p>
                  </TableCell>
                </TableRow>
              ))}
              {reports.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Badge variant="diamond">Parecer TCE</Badge>
                    <p className="mt-1 text-xs font-bold">{r.periodLabel}</p>
                  </TableCell>
                  <TableCell className="font-bold">{r.year}</TableCell>
                  <TableCell>
                    <p className="font-semibold text-ink">{r.title}</p>
                    <p className="mt-1 text-xs text-ink-muted">{r.summary}</p>
                  </TableCell>
                  <TableCell>{formatDateBR(r.publishedAt)}</TableCell>
                </TableRow>
              ))}
            </>
          )}
        </TableBody>
      </DataTable>

      <NonOccurrenceBox declarations={declarations} />
    </TransparencyShell>
  );
}

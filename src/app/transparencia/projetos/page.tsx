import React from "react";
import { notFound } from "next/navigation";
import { ExternalLink, FileText } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { labelPtBr, labelRegimeShort } from "@/lib/labels";
import { parseTransparencyFilters, queryProjetos } from "@/lib/pntp/queries";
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

export default async function ProjetosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryProjetos(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="projetos"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Projetos de Lei e Tramitação (20.3)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.3"]}
        title="20.3 — Projetos de Lei e Tramitação Completa"
        subtitle="Proposições protocoladas com ementa, autoria, regime de tramitação, pareceres de comissões e situação atual."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/projetos"
        dataset="projetos"
        filters={filters}
        searchPlaceholder="Buscar por protocolo, autor ou ementa..."
        extraSelects={[
          {
            name: "type",
            label: "Tipo",
            options: [
              { value: "PL_LEGISLATIVE", label: "PL Legislativo" },
              { value: "PL_EXECUTIVE", label: "PL Executivo" },
              { value: "PLC", label: "PL Complementar" },
              { value: "EMENDA_LOM", label: "Emenda à LOM" },
              { value: "DECRETO_LEGISLATIVO", label: "Decreto Legislativo" },
              { value: "RESOLUCAO", label: "Resolução" },
              { value: "INDICACAO", label: "Indicação" },
              { value: "REQUERIMENTO", label: "Requerimento" },
            ],
          },
        ]}
      />

      <DataTable caption="Projetos de lei e tramitação legislativa (PNTP 20.3)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Protocolo / Matéria</TableHeaderCell>
            <TableHeaderCell>Autor</TableHeaderCell>
            <TableHeaderCell>Ementa &amp; Pareceres</TableHeaderCell>
            <TableHeaderCell>Regime</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhuma proposição localizada para os filtros informados.
              </td>
            </TableRow>
          ) : (
            rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <p className="font-mono font-bold text-civic-950">{p.protocolNumber}</p>
                  <p className="text-xs font-semibold text-civic-800">
                    {labelPtBr(p.type)} nº {String(p.number).padStart(3, "0")}/{p.year}
                  </p>
                  <p className="text-xs text-ink-muted">{formatDateBR(p.protocolledAt)}</p>
                </TableCell>
                <TableCell className="text-xs font-semibold">{p.authorName}</TableCell>
                <TableCell className="text-xs">
                  <p className="text-ink">{p.summary}</p>
                  {p.attachmentUrl?.trim() && (
                    <div className="mt-2">
                      <a
                        href={p.attachmentUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-civic-200 bg-civic-50 px-3 py-1.5 text-xs font-semibold text-civic-900 transition-colors hover:bg-civic-100"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Abrir PDF Oficial</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  )}
                  {p.committeeReviews.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {p.committeeReviews.map((rev) => (
                        <Badge key={rev.id} variant="slate" className="text-[11px]">
                          {rev.committee.code}: {labelPtBr(rev.opinionResult ?? rev.status)}
                        </Badge>
                      ))}
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="navy">{labelRegimeShort(p.regime)}</Badge>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      p.status === "APPROVED" || p.status === "SANCTIONED" ? "green" : "yellow"
                    }
                  >
                    {labelPtBr(p.status)}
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

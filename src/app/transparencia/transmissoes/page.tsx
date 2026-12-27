import React from "react";
import { notFound } from "next/navigation";
import { ExternalLink, Tv } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateTimeBR } from "@/lib/format";
import { labelPtBr, labelSessionType } from "@/lib/labels";
import { parseTransparencyFilters, queryTransmissoes } from "@/lib/pntp/queries";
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

export default async function TransmissoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryTransmissoes(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="transmissoes"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Transmissões das Sessões (20.9)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.9"]}
        title="20.9 — Transmissão ao Vivo e Acervo de Sessões"
        subtitle="Transmissões oficiais das sessões plenárias e audiências públicas em vídeo."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      {chamber.youtubeChannelUrl && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-civic-200 bg-civic-50 p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold text-civic-950">
            <Tv className="h-5 w-5 text-civic-800" aria-hidden="true" />
            Canal oficial de transmissões da Câmara Municipal
          </div>
          <a
            href={chamber.youtubeChannelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-bold text-civic-900 hover:underline"
          >
            Abrir Canal Oficial
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      )}

      <TransparencyFiltersBar
        actionPath="/transparencia/transmissoes"
        dataset="transmissoes"
        filters={filters}
        searchPlaceholder="Buscar por título da sessão..."
      />

      <DataTable caption="Acervo de transmissões das sessões plenárias (PNTP 20.9)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Sessão</TableHeaderCell>
            <TableHeaderCell>Tipo / Data</TableHeaderCell>
            <TableHeaderCell>Situação</TableHeaderCell>
            <TableHeaderCell>Transmissão</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">
                Nenhuma sessão localizada para os filtros aplicados.
              </td>
            </TableRow>
          ) : (
            rows.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-bold text-ink">{s.title}</TableCell>
                <TableCell className="text-xs">
                  <Badge variant="navy">{labelSessionType(s.type)}</Badge>
                  <p className="mt-1 text-ink-muted">{formatDateTimeBR(s.scheduledAt)}</p>
                </TableCell>
                <TableCell>
                  <Badge variant={s.status === "CLOSED" ? "slate" : "green"}>{labelPtBr(s.status)}</Badge>
                </TableCell>
                <TableCell>
                  {s.youtubeStreamUrl ? (
                    <a
                      href={s.youtubeStreamUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-civic-800 hover:underline"
                    >
                      Assistir Gravação / Transmissão
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-xs text-ink-muted">Aguardando transmissão</span>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>
    </TransparencyShell>
  );
}

import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { parseTransparencyFilters, queryPatrimonioPublico } from "@/lib/pntp/queries";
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

export default async function PatrimonioPublicoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, transfers, lastRealUpdatedAt } = await queryPatrimonioPublico(chamber.id, filters);

  const totalBookValue = rows.reduce((acc, a) => acc + Number(a.currentBookValue.toString()), 0);

  return (
    <TransparencyShell
      currentSlug="patrimonio"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Patrimônio Público" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["PATRIMÔNIO", "GESTÃO INTERNA"]}
        criterionLinks={false}
        title="Controle de Patrimônio Público da Câmara"
        subtitle="Relação aberta de bens móveis e imóveis públicos alimentada automaticamente pelo Controle Patrimonial (MAX(Asset.updatedAt))."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/patrimonio"
        dataset="patrimonio"
        filters={filters}
        showYear={false}
        searchPlaceholder="Buscar por tombamento, bem, setor ou responsável..."
        extraSelects={[
          {
            name: "category",
            label: "Categoria",
            options: [
              { value: "INFORMATICA", label: "Informática" },
              { value: "MOBILIARIO", label: "Mobiliário" },
              { value: "AUDIOVISUAL", label: "Audiovisual" },
              { value: "VEICULO", label: "Veículo" },
              { value: "IMOVEL", label: "Imóvel" },
              { value: "EQUIPAMENTO", label: "Equipamento" },
            ],
          },
          {
            name: "condition",
            label: "Estado",
            options: [
              { value: "OTIMO", label: "Ótimo" },
              { value: "BOM", label: "Bom" },
              { value: "REGULAR", label: "Regular" },
              { value: "INSERVIVEL", label: "Inservível" },
              { value: "BAIXADO", label: "Baixado" },
            ],
          },
        ]}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Bens Públicos Listados</p>
          <p className="mt-1 text-lg font-extrabold text-civic-950">{rows.length}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface-elevated p-3.5">
          <p className="text-xs font-semibold text-ink-muted">Valor Contábil Atual Consolidado</p>
          <p className="mt-1 text-lg font-extrabold text-legislative-800">
            {formatCurrencyBRL(totalBookValue)}
          </p>
        </div>
      </div>

      <DataTable caption="Relação aberta de bens patrimoniais públicos da Câmara Municipal">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Tombamento</TableHeaderCell>
            <TableHeaderCell>Bem / Categoria</TableHeaderCell>
            <TableHeaderCell>Setor e Responsável</TableHeaderCell>
            <TableHeaderCell>Estado</TableHeaderCell>
            <TableHeaderCell>Aquisição / Contábil</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                Nenhum bem patrimonial encontrado para os filtros selecionados.
              </td>
            </TableRow>
          ) : (
            rows.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-mono font-bold text-civic-950">
                  {a.tombamentoNumber}
                </TableCell>
                <TableCell>
                  <p className="font-bold text-ink">{a.name}</p>
                  <p className="text-xs text-ink-muted">
                    {labelPtBr(a.category)} • {labelPtBr(a.assetType)}
                  </p>
                </TableCell>
                <TableCell className="text-xs">
                  <p className="font-semibold text-ink">{a.sector}</p>
                  <p className="text-ink-muted">{a.responsibleName}</p>
                </TableCell>
                <TableCell>
                  <Badge variant={a.condition === "BAIXADO" ? "red" : "green"}>
                    {labelPtBr(a.condition)}
                  </Badge>
                  {a.disposalReason && (
                    <p className="mt-1 text-[11px] text-ink-muted">{labelPtBr(a.disposalReason)}</p>
                  )}
                </TableCell>
                <TableCell className="text-xs">
                  <p>Aq.: {formatCurrencyBRL(a.acquisitionValue)}</p>
                  <p className="font-bold text-legislative-800">
                    Atual: {formatCurrencyBRL(a.currentBookValue)}
                  </p>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTable>

      {transfers.length > 0 && (
        <section className="mt-8" aria-labelledby="titulo-trb">
          <h2 id="titulo-trb" className="mb-3 text-base font-bold text-civic-950">
            Transferências Internas Recentes (TRB)
          </h2>
          <DataTable caption="Histórico público de movimentações patrimoniais (TRB)">
            <TableHead>
              <TableRow>
                <TableHeaderCell>TRB</TableHeaderCell>
                <TableHeaderCell>Bem</TableHeaderCell>
                <TableHeaderCell>Origem &rarr; Destino</TableHeaderCell>
                <TableHeaderCell>Data</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {transfers.map((tr) => (
                <TableRow key={tr.id}>
                  <TableCell className="font-mono text-xs font-bold">{tr.trbNumber}</TableCell>
                  <TableCell className="text-xs">
                    {tr.asset.tombamentoNumber} — {tr.asset.name}
                  </TableCell>
                  <TableCell className="text-xs">
                    {tr.fromSector} &rarr; <strong>{tr.toSector}</strong>
                  </TableCell>
                  <TableCell className="text-xs">{formatDateBR(tr.transferredAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </DataTable>
        </section>
      )}
    </TransparencyShell>
  );
}

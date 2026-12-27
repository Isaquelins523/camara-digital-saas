import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelPtBr, labelVehicleStatus } from "@/lib/labels";
import { parseTransparencyFilters, queryFrotaPublica } from "@/lib/pntp/queries";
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

export default async function FrotaPublicaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { vehicles, fuelLogs, monthlyTotals, lastRealUpdatedAt } = await queryFrotaPublica(
    chamber.id,
    filters
  );

  return (
    <TransparencyShell
      currentSlug="frota"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Frota Oficial e Combustível" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["FROTA", "COMBUSTÍVEL"]}
        criterionLinks={false}
        title="Frota Oficial e Controle de Combustível"
        subtitle="Relação oficial da frota e gastos mensais por veículo/combustível alimentados em tempo real (MAX(FuelLog.createdAt))."
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/frota"
        dataset="frota"
        filters={filters}
        showMonth
        searchPlaceholder="Buscar por placa, veículo ou posto..."
        extraSelects={[
          {
            name: "vehicleId",
            label: "Veículo",
            options: vehicles.map((v) => ({
              value: v.id,
              label: `${v.plate} — ${v.brand} ${v.model}`,
            })),
          },
        ]}
      />

      <section className="space-y-4" aria-labelledby="titulo-frota-veiculos">
        <h2 id="titulo-frota-veiculos" className="text-lg font-bold text-civic-950">
          Veículos Oficiais da Câmara ({vehicles.length})
        </h2>
        <DataTable caption="Relação oficial de veículos da Câmara Municipal">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Placa</TableHeaderCell>
              <TableHeaderCell>Marca / Modelo</TableHeaderCell>
              <TableHeaderCell>Lotação</TableHeaderCell>
              <TableHeaderCell>Combustível</TableHeaderCell>
              <TableHeaderCell>Hodômetro Atual</TableHeaderCell>
              <TableHeaderCell>Situação</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {vehicles.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="font-mono font-bold text-civic-950">{v.plate}</TableCell>
                <TableCell>
                  {v.brand} {v.model} ({v.year})
                </TableCell>
                <TableCell>{v.department}</TableCell>
                <TableCell>{labelPtBr(v.fuelType)}</TableCell>
                <TableCell className="font-mono">{v.currentOdometerKm} km</TableCell>
                <TableCell>
                  <Badge variant={v.status === "ACTIVE" ? "green" : "yellow"}>{labelVehicleStatus(v.status)}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      <section className="mt-8 space-y-4" aria-labelledby="titulo-frota-mensal">
        <h2 id="titulo-frota-mensal" className="text-lg font-bold text-civic-950">
          Gastos Mensais por Veículo e Combustível
        </h2>
        <DataTable caption="Totais mensais de abastecimentos por veículo e combustível">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Competência</TableHeaderCell>
              <TableHeaderCell>Veículo (Placa)</TableHeaderCell>
              <TableHeaderCell>Combustível</TableHeaderCell>
              <TableHeaderCell>Abastecimentos</TableHeaderCell>
              <TableHeaderCell>Litros Totais</TableHeaderCell>
              <TableHeaderCell>Valor Total (R$)</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {monthlyTotals.length === 0 ? (
              <TableRow>
                <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                  Nenhum abastecimento registrado para os filtros informados.
                </td>
              </TableRow>
            ) : (
              monthlyTotals.map((m) => (
                <TableRow key={m.key}>
                  <TableCell className="font-mono font-bold">
                    {String(m.month).padStart(2, "0")}/{m.year}
                  </TableCell>
                  <TableCell>
                    <strong className="font-mono">{m.plate}</strong> — {m.vehicleLabel}
                  </TableCell>
                  <TableCell>{labelPtBr(m.fuelType)}</TableCell>
                  <TableCell>{m.refuelsCount}</TableCell>
                  <TableCell className="font-semibold">{m.litersTotal.toFixed(2)} L</TableCell>
                  <TableCell className="font-bold text-legislative-800">
                    {formatCurrencyBRL(m.valueTotal)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </DataTable>
      </section>

      <section className="mt-8 space-y-4" aria-labelledby="titulo-frota-logs">
        <h2 id="titulo-frota-logs" className="text-lg font-bold text-civic-950">
          Detalhamento de Abastecimentos ({fuelLogs.length})
        </h2>
        <DataTable caption="Registros individuais de abastecimento da frota">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Requisição / Data</TableHeaderCell>
              <TableHeaderCell>Veículo</TableHeaderCell>
              <TableHeaderCell>Posto</TableHeaderCell>
              <TableHeaderCell>Litros / Hodômetro</TableHeaderCell>
              <TableHeaderCell>Valor</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {fuelLogs.slice(0, 30).map((l) => (
              <TableRow key={l.id}>
                <TableCell className="text-xs">
                  <p className="font-mono font-bold">{l.requisitionNumber}</p>
                  <p className="text-ink-muted">{formatDateBR(l.fueledAt)}</p>
                </TableCell>
                <TableCell className="text-xs font-semibold">{l.vehicle.plate}</TableCell>
                <TableCell className="text-xs">{l.stationName}</TableCell>
                <TableCell className="text-xs">
                  {l.liters} L • {l.odometerKm} km
                  {l.calculatedKmPerLiter ? ` (${l.calculatedKmPerLiter.toFixed(2)} km/L)` : ""}
                </TableCell>
                <TableCell className="font-bold">{formatCurrencyBRL(l.totalValue)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>
    </TransparencyShell>
  );
}

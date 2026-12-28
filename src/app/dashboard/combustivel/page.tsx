import React from "react";
import { requirePermission } from "@/lib/auth";
import {
  getChamberContractsWithFuelBalance,
  getFortalezaDateParts,
} from "@/lib/internal/fleet";
import { assertChamberId, prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import {
  CombustivelDashboard,
  type SerializedDriver,
  type SerializedFuelAlert,
  type SerializedFuelLog,
  type SerializedVehicle,
} from "@/components/internal/CombustivelDashboard";

export const dynamic = "force-dynamic";

export default async function CombustivelPage() {
  const [session, currentChamber] = await Promise.all([
    requirePermission("fleet:manage"),
    getCurrentChamber(),
  ]);

  const chamberId = assertChamberId(currentChamber?.id ?? session.chamberId);
  const chamber =
    currentChamber ??
    (await prisma.chamber.findUniqueOrThrow({ where: { id: chamberId } }));

  const now = new Date();
  const { monthStart, monthEnd } = getFortalezaDateParts(now);

  const [vehicles, monthlyGrouped, drivers, contracts, logs, alerts] = await Promise.all([
    prisma.vehicle.findMany({
      where: { chamberId },
      orderBy: [{ status: "asc" }, { plate: "asc" }],
    }),
    prisma.fuelLog.groupBy({
      by: ["vehicleId"],
      where: {
        chamberId,
        fueledAt: { gte: monthStart, lt: monthEnd },
      },
      _sum: { liters: true },
    }),
    prisma.driver.findMany({
      where: { chamberId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    getChamberContractsWithFuelBalance(chamberId),
    prisma.fuelLog.findMany({
      where: { chamberId },
      include: {
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        driver: { select: { id: true, name: true, cnhNumber: true } },
        contract: { select: { id: true, contractNumber: true, supplierName: true } },
      },
      orderBy: [{ fueledAt: "desc" }, { createdAt: "desc" }],
    }),
    prisma.fuelAlert.findMany({
      where: { chamberId },
      include: {
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        fuelLog: {
          select: {
            id: true,
            requisitionNumber: true,
            liters: true,
            totalValue: true,
            odometerKm: true,
            calculatedKmPerLiter: true,
            fueledAt: true,
          },
        },
      },
      orderBy: [{ resolved: "asc" }, { createdAt: "desc" }],
    }),
  ]);

  const monthMap = new Map(
    monthlyGrouped.map((row) => [row.vehicleId, Number((row._sum.liters ?? 0).toFixed(2))])
  );

  const serializedVehicles: SerializedVehicle[] = vehicles.map((v) => ({
    id: v.id,
    plate: v.plate,
    brand: v.brand,
    model: v.model,
    year: v.year,
    fuelType: v.fuelType,
    tankCapacityLiters: v.tankCapacityLiters,
    expectedMinKmPerLiter: v.expectedMinKmPerLiter,
    expectedMaxKmPerLiter: v.expectedMaxKmPerLiter,
    currentOdometerKm: v.currentOdometerKm,
    monthlyQuotaLiters: v.monthlyQuotaLiters,
    monthlyConsumedLiters: monthMap.get(v.id) ?? 0,
    department: v.department,
    status: v.status,
    isPublic: v.isPublic,
  }));

  const serializedDrivers: SerializedDriver[] = drivers.map((d) => ({
    id: d.id,
    name: d.name,
    cpfMasked: d.cpfMasked,
    cnhNumber: d.cnhNumber,
    cnhCategory: d.cnhCategory,
    cnhExpiresAt: d.cnhExpiresAt.toISOString(),
    isActive: d.isActive,
    isCnhExpired: d.cnhExpiresAt.getTime() < now.getTime(),
  }));

  const serializedLogs: SerializedFuelLog[] = logs.map((l) => ({
    id: l.id,
    vehicleId: l.vehicleId,
    driverId: l.driverId,
    contractId: l.contractId,
    requisitionNumber: l.requisitionNumber,
    stationName: l.stationName,
    fuelType: l.fuelType,
    liters: l.liters,
    unitPrice: Number(l.unitPrice),
    totalValue: Number(l.totalValue),
    odometerKm: l.odometerKm,
    previousOdometerKm: l.previousOdometerKm,
    distanceKm: l.distanceKm,
    calculatedKmPerLiter: l.calculatedKmPerLiter,
    fueledAt: l.fueledAt.toISOString(),
    hasAnomaly: l.hasAnomaly,
    odometerPhotoUrl: l.odometerPhotoUrl,
    vehicle: l.vehicle,
    driver: l.driver,
    contract: l.contract,
  }));

  const serializedAlerts: SerializedFuelAlert[] = alerts.map((a) => ({
    id: a.id,
    fuelLogId: a.fuelLogId,
    vehicleId: a.vehicleId,
    alertType: a.alertType,
    severity: a.severity,
    description: a.description,
    resolved: a.resolved,
    resolvedNote: a.resolvedNote,
    resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
    createdAt: a.createdAt.toISOString(),
    vehicle: a.vehicle,
    fuelLog: {
      ...a.fuelLog,
      totalValue: Number(a.fuelLog.totalValue),
      fueledAt: a.fuelLog.fueledAt.toISOString(),
    },
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Combustível & Frota" },
        ]}
      />
      <CombustivelDashboard
        chamberName={chamber.name}
        chamberSlug={chamber.slug}
        initialVehicles={serializedVehicles}
        initialDrivers={serializedDrivers}
        initialContracts={contracts}
        initialLogs={serializedLogs}
        initialAlerts={serializedAlerts}
      />
    </div>
  );
}

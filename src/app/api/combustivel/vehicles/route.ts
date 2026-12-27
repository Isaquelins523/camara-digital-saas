import { NextResponse } from "next/server";
import type { VehicleStatus } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { formatDateTimeBR } from "@/lib/format";
import {
  createVehicleSchema,
  FUEL_TYPE_LABELS,
  getFortalezaDateParts,
  VEHICLE_STATUS_LABELS,
} from "@/lib/internal/fleet";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamber, chamberId } = ctx;
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status")?.trim() as VehicleStatus | "" | null;
  const format = searchParams.get("format")?.trim().toLowerCase() as ExportFormat | "" | null;

  const { monthStart, monthEnd } = getFortalezaDateParts(new Date());

  const [vehicles, monthlyLogs, openAlerts] = await Promise.all([
    prisma.vehicle.findMany({
      where: {
        chamberId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ status: "asc" }, { plate: "asc" }],
    }),
    prisma.fuelLog.groupBy({
      by: ["vehicleId"],
      where: {
        chamberId,
        fueledAt: { gte: monthStart, lt: monthEnd },
      },
      _sum: { liters: true, totalValue: true },
    }),
    prisma.fuelAlert.groupBy({
      by: ["vehicleId"],
      where: { chamberId, resolved: false },
      _count: { _all: true },
    }),
  ]);

  const monthMap = new Map(
    monthlyLogs.map((row) => [
      row.vehicleId,
      {
        liters: Number((row._sum.liters ?? 0).toFixed(2)),
        totalValue: Number(row._sum.totalValue ?? 0),
      },
    ])
  );
  const alertMap = new Map(openAlerts.map((row) => [row.vehicleId, row._count._all]));

  const enriched = vehicles.map((v) => {
    const monthly = monthMap.get(v.id) ?? { liters: 0, totalValue: 0 };
    return {
      ...v,
      monthlyConsumedLiters: monthly.liters,
      monthlyRemainingQuotaLiters: Number(Math.max(0, v.monthlyQuotaLiters - monthly.liters).toFixed(2)),
      monthlySpentValue: Number(monthly.totalValue.toFixed(2)),
      openAlertsCount: alertMap.get(v.id) ?? 0,
    };
  });

  if (format === "csv" || format === "xlsx" || format === "json" || format === "pdf") {
    const latest = vehicles.reduce<Date | null>(
      (acc, v) => (!acc || v.updatedAt > acc ? v.updatedAt : acc),
      null
    );

    const exported = exportDataset({
      format,
      title: "Frota Oficial da Câmara Municipal",
      chamberName: chamber.name,
      updatedAtLabel: latest ? formatDateTimeBR(latest) : "Sem registros",
      columns: [
        { key: "plate", header: "Placa", width: 12 },
        { key: "brandModel", header: "Marca / Modelo", width: 28 },
        { key: "year", header: "Ano", width: 8 },
        { key: "fuelTypeLabel", header: "Combustível", width: 14 },
        { key: "department", header: "Setor", width: 24 },
        { key: "currentOdometerKm", header: "Hodômetro (km)", width: 16 },
        { key: "monthlyQuotaLiters", header: "Cota Mensal (L)", width: 16 },
        { key: "monthlyConsumedLiters", header: "Consumido Mês (L)", width: 18 },
        { key: "statusLabel", header: "Situação", width: 16 },
      ],
      rows: enriched.map((v) => ({
        plate: v.plate,
        brandModel: `${v.brand} ${v.model}`,
        year: v.year,
        fuelTypeLabel: FUEL_TYPE_LABELS[v.fuelType],
        department: v.department,
        currentOdometerKm: v.currentOdometerKm,
        monthlyQuotaLiters: v.monthlyQuotaLiters,
        monthlyConsumedLiters: v.monthlyConsumedLiters,
        statusLabel: VEHICLE_STATUS_LABELS[v.status],
      })),
      filtersSummary: status ? `Situação: ${status}` : "Toda a frota",
    });

    return new NextResponse(new Uint8Array(exported.buffer), {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="frota-${chamber.slug}.${exported.extension}"`,
      },
    });
  }

  return NextResponse.json({ vehicles: enriched });
}

export async function POST(req: Request) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = createVehicleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para cadastro de veículo.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const plate = parsed.data.plate.trim().toUpperCase();
  const duplicate = await prisma.vehicle.findUnique({
    where: { chamberId_plate: { chamberId, plate } },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json(
      { error: `Já existe um veículo cadastrado com a placa ${plate} nesta Câmara.` },
      { status: 409 }
    );
  }

  const vehicle = await prisma.vehicle.create({
    data: {
      chamberId,
      plate,
      brand: parsed.data.brand,
      model: parsed.data.model,
      year: parsed.data.year,
      fuelType: parsed.data.fuelType,
      tankCapacityLiters: parsed.data.tankCapacityLiters,
      expectedMinKmPerLiter: parsed.data.expectedMinKmPerLiter,
      expectedMaxKmPerLiter: parsed.data.expectedMaxKmPerLiter,
      currentOdometerKm: parsed.data.currentOdometerKm,
      monthlyQuotaLiters: parsed.data.monthlyQuotaLiters,
      department: parsed.data.department,
      status: parsed.data.status,
      isPublic: parsed.data.isPublic,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "VEHICLE_CREATED",
    entityType: "Vehicle",
    entityId: vehicle.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      plate: vehicle.plate,
      model: `${vehicle.brand} ${vehicle.model}`,
      status: vehicle.status,
      monthlyQuotaLiters: vehicle.monthlyQuotaLiters,
    },
  });

  return NextResponse.json({ vehicle }, { status: 201 });
}

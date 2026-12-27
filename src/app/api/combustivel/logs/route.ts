import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { formatDateTimeBR } from "@/lib/format";
import {
  createFuelLogSchema,
  createFuelLogWithAntifraud,
  FUEL_LOG_EXPORT_COLUMNS,
  formatFuelLogExportRow,
  getChamberContractsWithFuelBalance,
} from "@/lib/internal/fleet";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamber, chamberId } = ctx;
  const { searchParams } = new URL(req.url);

  const vehicleId = searchParams.get("vehicleId")?.trim() ?? "";
  const driverId = searchParams.get("driverId")?.trim() ?? "";
  const contractId = searchParams.get("contractId")?.trim() ?? "";
  const onlyAnomalies = searchParams.get("hasAnomaly") === "true";
  const yearParam = searchParams.get("year");
  const monthParam = searchParams.get("month");
  const format = searchParams.get("format")?.trim().toLowerCase() as ExportFormat | "" | null;

  const where: Prisma.FuelLogWhereInput = { chamberId };
  if (vehicleId) where.vehicleId = vehicleId;
  if (driverId) where.driverId = driverId;
  if (contractId) where.contractId = contractId;
  if (onlyAnomalies) where.hasAnomaly = true;

  if (yearParam) {
    const year = Number.parseInt(yearParam, 10);
    if (Number.isFinite(year)) {
      const month = monthParam ? Number.parseInt(monthParam, 10) : null;
      if (month && month >= 1 && month <= 12) {
        const start = new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00-03:00`);
        const nextM = month === 12 ? 1 : month + 1;
        const nextY = month === 12 ? year + 1 : year;
        const end = new Date(`${nextY}-${String(nextM).padStart(2, "0")}-01T00:00:00-03:00`);
        where.fueledAt = { gte: start, lt: end };
      } else {
        where.fueledAt = {
          gte: new Date(`${year}-01-01T00:00:00-03:00`),
          lt: new Date(`${year + 1}-01-01T00:00:00-03:00`),
        };
      }
    }
  }

  const [logs, contracts] = await Promise.all([
    prisma.fuelLog.findMany({
      where,
      include: {
        vehicle: { select: { id: true, plate: true, brand: true, model: true } },
        driver: { select: { id: true, name: true, cnhNumber: true } },
        contract: { select: { id: true, contractNumber: true, supplierName: true } },
        alerts: true,
      },
      orderBy: [{ fueledAt: "desc" }, { createdAt: "desc" }],
    }),
    getChamberContractsWithFuelBalance(chamberId),
  ]);

  if (format === "csv" || format === "xlsx" || format === "json" || format === "pdf") {
    const latest = logs[0]?.fueledAt;
    const exported = exportDataset({
      format,
      title: "Relatório de Abastecimentos e Consumo da Frota",
      chamberName: chamber.name,
      updatedAtLabel: latest ? formatDateTimeBR(latest) : "Sem abastecimentos",
      columns: FUEL_LOG_EXPORT_COLUMNS,
      rows: logs.map(formatFuelLogExportRow),
      filtersSummary: [
        yearParam ? `Ano: ${yearParam}` : null,
        monthParam ? `Mês: ${monthParam}` : null,
        onlyAnomalies ? "Somente anomalias" : null,
      ]
        .filter(Boolean)
        .join(" | "),
    });

    return new NextResponse(new Uint8Array(exported.buffer), {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="abastecimentos-${chamber.slug}.${exported.extension}"`,
      },
    });
  }

  return NextResponse.json({
    logs: logs.map((log) => ({
      ...log,
      unitPrice: Number(log.unitPrice),
      totalValue: Number(log.totalValue),
    })),
    contracts,
  });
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

  const parsed = createFuelLogSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para registro de abastecimento.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const result = await createFuelLogWithAntifraud({
    chamberId,
    session: {
      userId: session.userId,
      role: session.role,
      name: session.name,
    },
    input: parsed.data,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, code: result.code },
      { status: result.status }
    );
  }

  return NextResponse.json(
    {
      fuelLog: {
        ...result.fuelLog,
        unitPrice: Number(result.fuelLog.unitPrice),
        totalValue: Number(result.fuelLog.totalValue),
      },
      alerts: result.alerts,
      contractBalance: result.contractBalance,
    },
    { status: 201 }
  );
}

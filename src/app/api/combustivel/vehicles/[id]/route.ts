import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { updateVehicleSchema } from "@/lib/internal/fleet";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId } = ctx;
  const { id } = await context.params;

  const vehicle = await prisma.vehicle.findFirst({
    where: { id, chamberId },
    include: {
      fuelLogs: { orderBy: { fueledAt: "desc" }, take: 20 },
      fuelAlerts: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });

  if (!vehicle) {
    return NextResponse.json({ error: "Veículo não encontrado." }, { status: 404 });
  }

  return NextResponse.json({ vehicle });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = updateVehicleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para atualizar veículo.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.vehicle.findFirst({
    where: { id, chamberId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Veículo não encontrado." }, { status: 404 });
  }

  const nextMin = parsed.data.expectedMinKmPerLiter ?? existing.expectedMinKmPerLiter;
  const nextMax = parsed.data.expectedMaxKmPerLiter ?? existing.expectedMaxKmPerLiter;
  if (nextMin > nextMax) {
    return NextResponse.json(
      { error: "Consumo mínimo (km/L) não pode exceder o máximo." },
      { status: 400 }
    );
  }

  const updated = await prisma.vehicle.update({
    where: { id: existing.id },
    data: {
      brand: parsed.data.brand ?? existing.brand,
      model: parsed.data.model ?? existing.model,
      year: parsed.data.year ?? existing.year,
      fuelType: parsed.data.fuelType ?? existing.fuelType,
      tankCapacityLiters: parsed.data.tankCapacityLiters ?? existing.tankCapacityLiters,
      expectedMinKmPerLiter: nextMin,
      expectedMaxKmPerLiter: nextMax,
      monthlyQuotaLiters: parsed.data.monthlyQuotaLiters ?? existing.monthlyQuotaLiters,
      department: parsed.data.department ?? existing.department,
      status: parsed.data.status ?? existing.status,
      isPublic: parsed.data.isPublic ?? existing.isPublic,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "VEHICLE_UPDATED",
    entityType: "Vehicle",
    entityId: updated.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      plate: updated.plate,
      changes: parsed.data,
    },
  });

  return NextResponse.json({ vehicle: updated });
}

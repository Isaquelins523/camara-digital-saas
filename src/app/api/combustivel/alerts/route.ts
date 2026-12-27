import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId } = ctx;
  const { searchParams } = new URL(req.url);
  const resolvedParam = searchParams.get("resolved");

  const alerts = await prisma.fuelAlert.findMany({
    where: {
      chamberId,
      ...(resolvedParam === "true"
        ? { resolved: true }
        : resolvedParam === "false"
        ? { resolved: false }
        : {}),
    },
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
  });

  return NextResponse.json({
    alerts: alerts.map((a) => ({
      ...a,
      fuelLog: {
        ...a.fuelLog,
        totalValue: Number(a.fuelLog.totalValue),
      },
    })),
  });
}

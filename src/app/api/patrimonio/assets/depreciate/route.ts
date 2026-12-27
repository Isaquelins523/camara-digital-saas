import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { calculateLinearDepreciation } from "@/lib/internal/depreciation";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const depreciateSchema = z.object({
  assetId: z.string().trim().optional(),
  referenceDate: z.coerce.date().optional(),
});

export async function POST(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = depreciateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parâmetros inválidos para depreciação.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const referenceDate = parsed.data.referenceDate ?? new Date();

  const assets = await prisma.asset.findMany({
    where: {
      chamberId,
      condition: { not: "BAIXADO" },
      ...(parsed.data.assetId ? { id: parsed.data.assetId } : {}),
    },
    orderBy: { tombamentoNumber: "asc" },
  });

  if (parsed.data.assetId && assets.length === 0) {
    return NextResponse.json(
      { error: "Bem ativo não encontrado para cálculo de depreciação." },
      { status: 404 }
    );
  }

  const results: Array<{
    id: string;
    tombamentoNumber: string;
    previousBookValue: number;
    currentBookValue: number;
    monthlyDepreciation: number;
    elapsedMonths: number;
  }> = [];

  await prisma.$transaction(async (tx) => {
    for (const asset of assets) {
      const calc = calculateLinearDepreciation({
        acquisitionValue: Number(asset.acquisitionValue),
        residualValue: Number(asset.residualValue),
        usefulLifeMonths: asset.usefulLifeMonths,
        acquisitionDate: asset.acquisitionDate,
        referenceDate,
      });

      const previousBookValue = Number(asset.currentBookValue);
      await tx.asset.update({
        where: { id: asset.id },
        data: {
          currentBookValue: calc.currentBookValue.toFixed(2),
        },
      });

      results.push({
        id: asset.id,
        tombamentoNumber: asset.tombamentoNumber,
        previousBookValue,
        currentBookValue: calc.currentBookValue,
        monthlyDepreciation: calc.monthlyDepreciation,
        elapsedMonths: calc.elapsedMonths,
      });
    }
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "ASSET_DEPRECIATION_RUN",
    entityType: "Asset",
    entityId: parsed.data.assetId ?? chamberId,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      referenceDate: referenceDate.toISOString(),
      updatedCount: results.length,
      totalBookValue: Number(
        results.reduce((acc, item) => acc + item.currentBookValue, 0).toFixed(2)
      ),
    },
  });

  return NextResponse.json({
    referenceDate: referenceDate.toISOString(),
    updatedCount: results.length,
    results,
  });
}

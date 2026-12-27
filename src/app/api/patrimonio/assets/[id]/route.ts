import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { updateAssetSchema } from "@/lib/internal/assets";
import { calculateLinearDepreciation } from "@/lib/internal/depreciation";
import { prisma } from "@/lib/prisma";
import { renderQrCodeSvg } from "@/lib/qrcode";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId } = ctx;
  const { id } = await context.params;

  const asset = await prisma.asset.findFirst({
    where: { id, chamberId },
    include: {
      transfers: {
        orderBy: { transferredAt: "desc" },
      },
      inventoryChecks: {
        include: {
          campaign: { select: { id: true, title: true, year: true, status: true } },
        },
        orderBy: { checkedAt: "desc" },
      },
    },
  });

  if (!asset) {
    return NextResponse.json({ error: "Bem patrimonial não encontrado." }, { status: 404 });
  }

  const depreciation = calculateLinearDepreciation({
    acquisitionValue: Number(asset.acquisitionValue),
    residualValue: Number(asset.residualValue),
    usefulLifeMonths: asset.usefulLifeMonths,
    acquisitionDate: asset.acquisitionDate,
  });

  return NextResponse.json({
    asset: {
      ...asset,
      acquisitionValue: Number(asset.acquisitionValue),
      residualValue: Number(asset.residualValue),
      currentBookValue: Number(asset.currentBookValue),
      qrSvg: renderQrCodeSvg(asset.qrCodeToken, {
        size: 180,
        title: `QR Code ${asset.tombamentoNumber}`,
      }),
    },
    depreciation,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = updateAssetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para atualização.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.asset.findFirst({
    where: { id, chamberId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Bem patrimonial não encontrado." }, { status: 404 });
  }
  if (existing.condition === "BAIXADO") {
    return NextResponse.json(
      { error: "Bem baixado não pode ter dados operacionais alterados." },
      { status: 409 }
    );
  }

  const nextResidual =
    parsed.data.residualValue !== undefined
      ? parsed.data.residualValue
      : Number(existing.residualValue);
  if (nextResidual > Number(existing.acquisitionValue)) {
    return NextResponse.json(
      { error: "Valor residual não pode exceder o valor de aquisição." },
      { status: 400 }
    );
  }

  const nextSector = parsed.data.sector ?? parsed.data.locationSector ?? existing.sector;

  const updated = await prisma.asset.update({
    where: { id: existing.id },
    data: {
      name: parsed.data.name ?? existing.name,
      description:
        parsed.data.description !== undefined ? parsed.data.description : existing.description,
      category: parsed.data.category ?? existing.category,
      assetType: parsed.data.assetType ?? existing.assetType,
      sector: nextSector,
      responsibleName: parsed.data.responsibleName ?? existing.responsibleName,
      residualValue: nextResidual.toFixed(2),
      usefulLifeMonths: parsed.data.usefulLifeMonths ?? existing.usefulLifeMonths,
      condition: parsed.data.condition ?? existing.condition,
      invoiceNumber:
        parsed.data.invoiceNumber !== undefined
          ? parsed.data.invoiceNumber
          : existing.invoiceNumber,
      isPublic: parsed.data.isPublic ?? existing.isPublic,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "ASSET_UPDATED",
    entityType: "Asset",
    entityId: updated.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      tombamentoNumber: updated.tombamentoNumber,
      changes: parsed.data,
    },
  });

  return NextResponse.json({
    asset: {
      ...updated,
      acquisitionValue: Number(updated.acquisitionValue),
      residualValue: Number(updated.residualValue),
      currentBookValue: Number(updated.currentBookValue),
    },
  });
}

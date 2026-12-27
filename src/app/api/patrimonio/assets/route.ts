import { NextResponse } from "next/server";
import type { AssetCategory, AssetCondition, AssetType, Prisma } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { formatDateTimeBR, normalizeSearchText } from "@/lib/format";
import {
  ASSET_EXPORT_COLUMNS,
  buildAssetQrToken,
  createAssetSchema,
  formatAssetExportRow,
  normalizeAssetCreateInput,
} from "@/lib/internal/assets";
import { calculateLinearDepreciation } from "@/lib/internal/depreciation";
import { prisma } from "@/lib/prisma";
import { renderQrCodeSvg } from "@/lib/qrcode";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamber, chamberId } = ctx;
  const { searchParams } = new URL(req.url);

  const q = searchParams.get("q")?.trim() ?? "";
  const qrCodeToken = searchParams.get("qrCodeToken")?.trim() ?? "";
  const tombamentoNumber = searchParams.get("tombamentoNumber")?.trim() ?? "";
  const category = searchParams.get("category")?.trim() as AssetCategory | "" | null;
  const assetType = searchParams.get("assetType")?.trim() as AssetType | "" | null;
  const condition = searchParams.get("condition")?.trim() as AssetCondition | "" | null;
  const sector = searchParams.get("sector")?.trim() ?? "";
  const format = searchParams.get("format")?.trim().toLowerCase() as ExportFormat | "" | null;

  const where: Prisma.AssetWhereInput = { chamberId };
  if (qrCodeToken) {
    where.qrCodeToken = qrCodeToken;
  }
  if (tombamentoNumber) {
    where.tombamentoNumber = tombamentoNumber;
  }
  if (category) {
    where.category = category;
  }
  if (assetType) {
    where.assetType = assetType;
  }
  if (condition) {
    where.condition = condition;
  }
  if (sector) {
    where.sector = { contains: sector, mode: "insensitive" };
  }

  const assets = await prisma.asset.findMany({
    where,
    include: {
      transfers: {
        orderBy: { transferredAt: "desc" },
        take: 3,
      },
    },
    orderBy: [{ tombamentoNumber: "asc" }],
  });

  const normalizedQuery = q ? normalizeSearchText(q) : "";
  const filtered = normalizedQuery
    ? assets.filter((asset) => {
        const haystack = normalizeSearchText(
          `${asset.tombamentoNumber} ${asset.qrCodeToken} ${asset.name} ${asset.sector} ${asset.responsibleName}`
        );
        return haystack.includes(normalizedQuery);
      })
    : assets;

  if (format === "csv" || format === "xlsx" || format === "json" || format === "pdf") {
    const latestUpdatedAt = filtered.reduce<Date | null>(
      (latest, item) => (!latest || item.updatedAt > latest ? item.updatedAt : latest),
      null
    );

    const exported = exportDataset({
      format,
      title: "Inventário de Bens Patrimoniais",
      chamberName: chamber.name,
      updatedAtLabel: latestUpdatedAt ? formatDateTimeBR(latestUpdatedAt) : "Sem movimentações",
      columns: ASSET_EXPORT_COLUMNS,
      rows: filtered.map(formatAssetExportRow),
      filtersSummary: [
        q ? `Busca: ${q}` : null,
        category ? `Categoria: ${category}` : null,
        assetType ? `Tipo: ${assetType}` : null,
        condition ? `Estado: ${condition}` : null,
      ]
        .filter(Boolean)
        .join(" | "),
    });

    return new NextResponse(new Uint8Array(exported.buffer), {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="patrimonio-${chamber.slug}.${exported.extension}"`,
      },
    });
  }

  const enriched = filtered.map((asset) => ({
    ...asset,
    acquisitionValue: Number(asset.acquisitionValue),
    residualValue: Number(asset.residualValue),
    currentBookValue: Number(asset.currentBookValue),
    qrSvg: renderQrCodeSvg(asset.qrCodeToken, {
      size: 160,
      title: `QR Code ${asset.tombamentoNumber}`,
    }),
  }));

  const summary = {
    totalAssets: enriched.length,
    activeAssets: enriched.filter((a) => a.condition !== "BAIXADO").length,
    disposedAssets: enriched.filter((a) => a.condition === "BAIXADO").length,
    totalAcquisitionValue: Number(
      enriched.reduce((acc, a) => acc + a.acquisitionValue, 0).toFixed(2)
    ),
    totalBookValue: Number(
      enriched
        .filter((a) => a.condition !== "BAIXADO")
        .reduce((acc, a) => acc + a.currentBookValue, 0)
        .toFixed(2)
    ),
  };

  return NextResponse.json({
    assets: enriched,
    summary,
  });
}

export async function POST(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamber, chamberId, session } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = createAssetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para cadastro de bem.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const normalized = normalizeAssetCreateInput(parsed.data);

  const duplicate = await prisma.asset.findUnique({
    where: {
      chamberId_tombamentoNumber: {
        chamberId,
        tombamentoNumber: normalized.tombamentoNumber,
      },
    },
    select: { id: true },
  });

  if (duplicate) {
    return NextResponse.json(
      {
        error: `Já existe um bem cadastrado com o tombamento ${normalized.tombamentoNumber} nesta Câmara.`,
      },
      { status: 409 }
    );
  }

  const qrCodeToken = buildAssetQrToken(chamber.slug, normalized.tombamentoNumber);
  const depreciation = calculateLinearDepreciation({
    acquisitionValue: normalized.acquisitionValue,
    residualValue: normalized.residualValue,
    usefulLifeMonths: normalized.usefulLifeMonths,
    acquisitionDate: normalized.acquisitionDate,
  });

  const asset = await prisma.asset.create({
    data: {
      chamberId,
      tombamentoNumber: normalized.tombamentoNumber,
      qrCodeToken,
      name: normalized.name,
      description: normalized.description,
      category: normalized.category,
      assetType: normalized.assetType,
      sector: normalized.sector,
      responsibleName: normalized.responsibleName,
      acquisitionDate: normalized.acquisitionDate,
      acquisitionValue: normalized.acquisitionValue.toFixed(2),
      usefulLifeMonths: normalized.usefulLifeMonths,
      residualValue: normalized.residualValue.toFixed(2),
      currentBookValue: depreciation.currentBookValue.toFixed(2),
      condition: normalized.condition,
      invoiceNumber: normalized.invoiceNumber,
      isPublic: normalized.isPublic,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "ASSET_CREATED",
    entityType: "Asset",
    entityId: asset.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      tombamentoNumber: asset.tombamentoNumber,
      qrCodeToken: asset.qrCodeToken,
      name: asset.name,
      category: asset.category,
      assetType: asset.assetType,
      sector: asset.sector,
      acquisitionValue: Number(asset.acquisitionValue),
      currentBookValue: Number(asset.currentBookValue),
      isPublic: asset.isPublic,
    },
  });

  return NextResponse.json(
    {
      asset: {
        ...asset,
        acquisitionValue: Number(asset.acquisitionValue),
        residualValue: Number(asset.residualValue),
        currentBookValue: Number(asset.currentBookValue),
        qrSvg: renderQrCodeSvg(asset.qrCodeToken, {
          size: 160,
          title: `QR Code ${asset.tombamentoNumber}`,
        }),
      },
      depreciation,
    },
    { status: 201 }
  );
}

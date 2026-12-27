import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { buildInventoryItemFields, inventoryCheckSchema } from "@/lib/internal/assets";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = inventoryCheckSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para conferência via QR Code.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const campaign = await prisma.inventoryCampaign.findFirst({
    where: { id: parsed.data.campaignId, chamberId },
  });
  if (!campaign) {
    return NextResponse.json({ error: "Campanha de inventário não encontrada." }, { status: 404 });
  }
  if (campaign.status !== "OPEN") {
    return NextResponse.json(
      { error: "Campanha de inventário já encerrada." },
      { status: 409 }
    );
  }

  const tagLookup = (parsed.data.tombamentoNumber ?? parsed.data.assetTag)?.trim().toUpperCase();
  const asset = await prisma.asset.findFirst({
    where: {
      chamberId,
      ...(parsed.data.assetId
        ? { id: parsed.data.assetId }
        : parsed.data.qrCodeToken
        ? { qrCodeToken: parsed.data.qrCodeToken.trim() }
        : { tombamentoNumber: tagLookup }),
    },
  });

  if (!asset) {
    return NextResponse.json(
      { error: "Bem patrimonial não localizado pelo token QR ou tombamento nesta Câmara." },
      { status: 404 }
    );
  }

  const fields = buildInventoryItemFields({
    status: parsed.data.status,
    found: parsed.data.found,
    observedCondition: parsed.data.observedCondition,
    assetCondition: asset.condition,
    notes: parsed.data.notes,
  });

  const now = new Date();
  const item = await prisma.inventoryCheckItem.upsert({
    where: {
      campaignId_assetId: {
        campaignId: campaign.id,
        assetId: asset.id,
      },
    },
    update: {
      found: fields.found,
      observedCondition: fields.observedCondition,
      notes: fields.notes,
      checkedAt: now,
      checkedByUserId: session.userId,
    },
    create: {
      chamberId,
      campaignId: campaign.id,
      assetId: asset.id,
      found: fields.found,
      observedCondition: fields.observedCondition,
      notes: fields.notes,
      checkedAt: now,
      checkedByUserId: session.userId,
    },
    include: {
      asset: {
        select: {
          id: true,
          tombamentoNumber: true,
          qrCodeToken: true,
          name: true,
          sector: true,
          condition: true,
        },
      },
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "INVENTORY_ITEM_CHECKED",
    entityType: "InventoryCheckItem",
    entityId: item.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      campaignId: campaign.id,
      assetId: asset.id,
      tombamentoNumber: asset.tombamentoNumber,
      qrCodeToken: asset.qrCodeToken,
      scanStatus: fields.scanStatus,
      found: fields.found,
      observedCondition: fields.observedCondition,
      notes: fields.notes,
    },
  });

  return NextResponse.json(
    {
      item: {
        ...item,
        scanStatus: fields.scanStatus,
      },
    },
    { status: 201 }
  );
}

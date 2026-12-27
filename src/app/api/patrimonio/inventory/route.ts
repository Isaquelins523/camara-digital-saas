import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import {
  buildInventoryItemFields,
  createInventoryCampaignSchema,
  deriveInventoryScanStatus,
  inventoryCheckSchema,
} from "@/lib/internal/assets";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId } = ctx;

  const [campaigns, totalActiveAssets] = await Promise.all([
    prisma.inventoryCampaign.findMany({
      where: { chamberId },
      include: {
        items: {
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
          orderBy: { checkedAt: "desc" },
        },
      },
      orderBy: [{ startedAt: "desc" }],
    }),
    prisma.asset.count({
      where: { chamberId, condition: { not: "BAIXADO" } },
    }),
  ]);

  const enriched = campaigns.map((campaign) => {
    const itemsWithStatus = campaign.items.map((item) => ({
      ...item,
      scanStatus: deriveInventoryScanStatus(item),
    }));
    const foundCount = itemsWithStatus.filter((i) => i.scanStatus === "FOUND").length;
    const divergentCount = itemsWithStatus.filter((i) => i.scanStatus === "DIVERGENT").length;
    const notFoundCount = itemsWithStatus.filter((i) => i.scanStatus === "NOT_FOUND").length;

    return {
      ...campaign,
      items: itemsWithStatus,
      stats: {
        totalActiveAssets,
        checkedCount: itemsWithStatus.length,
        foundCount,
        divergentCount,
        notFoundCount,
      },
    };
  });

  return NextResponse.json({ campaigns: enriched });
}

export async function POST(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  // Permite tanto criar campanha quanto registrar conferência/scan QR no mesmo endpoint
  const isScanPayload =
    body.action === "scan" ||
    Boolean(body.campaignId && (body.qrCodeToken || body.tombamentoNumber || body.assetTag || body.assetId));

  if (isScanPayload) {
    const parsedScan = inventoryCheckSchema.safeParse(body);
    if (!parsedScan.success) {
      return NextResponse.json(
        { error: "Dados inválidos para conferência de inventário.", details: parsedScan.error.flatten() },
        { status: 400 }
      );
    }

    const campaign = await prisma.inventoryCampaign.findFirst({
      where: { id: parsedScan.data.campaignId, chamberId },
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

    const tagLookup = (parsedScan.data.tombamentoNumber ?? parsedScan.data.assetTag)?.trim().toUpperCase();
    const asset = await prisma.asset.findFirst({
      where: {
        chamberId,
        ...(parsedScan.data.assetId
          ? { id: parsedScan.data.assetId }
          : parsedScan.data.qrCodeToken
          ? { qrCodeToken: parsedScan.data.qrCodeToken.trim() }
          : { tombamentoNumber: tagLookup }),
      },
    });

    if (!asset) {
      return NextResponse.json(
        { error: "Bem patrimonial não localizado pelo código QR ou tombamento nesta Câmara." },
        { status: 404 }
      );
    }

    const fields = buildInventoryItemFields({
      status: parsedScan.data.status,
      found: parsedScan.data.found,
      observedCondition: parsedScan.data.observedCondition,
      assetCondition: asset.condition,
      notes: parsedScan.data.notes,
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

  const parsedCampaign = createInventoryCampaignSchema.safeParse(body);
  if (!parsedCampaign.success) {
    return NextResponse.json(
      { error: "Dados inválidos para criação de campanha.", details: parsedCampaign.error.flatten() },
      { status: 400 }
    );
  }

  const campaign = await prisma.inventoryCampaign.create({
    data: {
      chamberId,
      year: parsedCampaign.data.year,
      title: parsedCampaign.data.title,
      status: "OPEN",
      responsibleUserId: session.userId,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "INVENTORY_CAMPAIGN_CREATED",
    entityType: "InventoryCampaign",
    entityId: campaign.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      year: campaign.year,
      title: campaign.title,
    },
  });

  return NextResponse.json({ campaign }, { status: 201 });
}

const concludeCampaignSchema = z.object({
  campaignId: z.string().trim().min(1),
  status: z.enum(["OPEN", "CONCLUDED"]).default("CONCLUDED"),
});

export async function PATCH(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = concludeCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para atualizar campanha.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.inventoryCampaign.findFirst({
    where: { id: parsed.data.campaignId, chamberId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Campanha de inventário não encontrada." }, { status: 404 });
  }

  const updated = await prisma.inventoryCampaign.update({
    where: { id: existing.id },
    data: {
      status: parsed.data.status,
      endedAt: parsed.data.status === "CONCLUDED" ? new Date() : null,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "INVENTORY_CAMPAIGN_UPDATED",
    entityType: "InventoryCampaign",
    entityId: updated.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: { status: updated.status },
  });

  return NextResponse.json({ campaign: updated });
}

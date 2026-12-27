import React from "react";
import { requirePermission } from "@/lib/auth";
import { deriveInventoryScanStatus } from "@/lib/internal/assets";
import { assertChamberId, prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import {
  PatrimonioDashboard,
  type SerializedAsset,
  type SerializedInventoryCampaign,
  type SerializedTransfer,
} from "@/components/internal/PatrimonioDashboard";

export const dynamic = "force-dynamic";

export default async function PatrimonioPage() {
  const [session, currentChamber] = await Promise.all([
    requirePermission("assets:manage"),
    getCurrentChamber(),
  ]);

  const chamberId = assertChamberId(currentChamber?.id ?? session.chamberId);
  const chamber =
    currentChamber ??
    (await prisma.chamber.findUniqueOrThrow({ where: { id: chamberId } }));

  const [assets, transfers, campaigns] = await Promise.all([
    prisma.asset.findMany({
      where: { chamberId },
      orderBy: [{ tombamentoNumber: "asc" }],
    }),
    prisma.assetTransfer.findMany({
      where: { chamberId },
      include: {
        asset: {
          select: {
            id: true,
            tombamentoNumber: true,
            name: true,
            condition: true,
            qrCodeToken: true,
          },
        },
      },
      orderBy: { transferredAt: "desc" },
    }),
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
      orderBy: { startedAt: "desc" },
    }),
  ]);

  const serializedAssets: SerializedAsset[] = assets.map((a) => ({
    id: a.id,
    tombamentoNumber: a.tombamentoNumber,
    qrCodeToken: a.qrCodeToken,
    name: a.name,
    description: a.description,
    category: a.category,
    assetType: a.assetType,
    sector: a.sector,
    responsibleName: a.responsibleName,
    acquisitionDate: a.acquisitionDate.toISOString(),
    acquisitionValue: Number(a.acquisitionValue),
    usefulLifeMonths: a.usefulLifeMonths,
    residualValue: Number(a.residualValue),
    currentBookValue: Number(a.currentBookValue),
    condition: a.condition,
    invoiceNumber: a.invoiceNumber,
    disposalDate: a.disposalDate ? a.disposalDate.toISOString() : null,
    disposalReason: a.disposalReason,
    disposalAct: a.disposalAct,
    isPublic: a.isPublic,
    updatedAt: a.updatedAt.toISOString(),
  }));

  const serializedTransfers: SerializedTransfer[] = transfers.map((t) => ({
    id: t.id,
    assetId: t.assetId,
    trbNumber: t.trbNumber,
    fromSector: t.fromSector,
    toSector: t.toSector,
    fromResponsible: t.fromResponsible,
    toResponsible: t.toResponsible,
    reason: t.reason,
    transferredAt: t.transferredAt.toISOString(),
    asset: t.asset,
  }));

  const serializedCampaigns: SerializedInventoryCampaign[] = campaigns.map((c) => ({
    id: c.id,
    year: c.year,
    title: c.title,
    status: c.status,
    startedAt: c.startedAt.toISOString(),
    endedAt: c.endedAt ? c.endedAt.toISOString() : null,
    items: c.items.map((item) => ({
      id: item.id,
      campaignId: item.campaignId,
      assetId: item.assetId,
      found: item.found,
      scanStatus: deriveInventoryScanStatus(item),
      observedCondition: item.observedCondition,
      notes: item.notes,
      checkedAt: item.checkedAt.toISOString(),
      asset: item.asset,
    })),
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Controle de Patrimônio" },
        ]}
      />
      <PatrimonioDashboard
        chamberName={chamber.name}
        chamberSlug={chamber.slug}
        initialAssets={serializedAssets}
        initialTransfers={serializedTransfers}
        initialCampaigns={serializedCampaigns}
      />
    </div>
  );
}

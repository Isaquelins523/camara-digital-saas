import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { formatDateTimeBR } from "@/lib/format";
import {
  createTransferSchema,
  generateNextTrbNumber,
  TRB_EXPORT_COLUMNS,
} from "@/lib/internal/assets";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamber, chamberId } = ctx;
  const { searchParams } = new URL(req.url);
  const assetId = searchParams.get("assetId")?.trim() ?? "";
  const format = searchParams.get("format")?.trim().toLowerCase() as ExportFormat | "" | null;

  const transfers = await prisma.assetTransfer.findMany({
    where: {
      chamberId,
      ...(assetId ? { assetId } : {}),
    },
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
  });

  if (format === "csv" || format === "xlsx" || format === "json" || format === "pdf") {
    const latest = transfers[0]?.transferredAt;
    const exported = exportDataset({
      format,
      title: "Termos de Responsabilidade de Bens (TRB)",
      chamberName: chamber.name,
      updatedAtLabel: latest ? formatDateTimeBR(latest) : "Sem transferências",
      columns: TRB_EXPORT_COLUMNS,
      rows: transfers.map((t) => ({
        trbNumber: t.trbNumber,
        tombamentoNumber: t.asset.tombamentoNumber,
        assetName: t.asset.name,
        fromSector: t.fromSector,
        toSector: t.toSector,
        fromResponsible: t.fromResponsible,
        toResponsible: t.toResponsible,
        reason: t.reason,
        transferredAtLabel: formatDateTimeBR(t.transferredAt),
      })),
      filtersSummary: assetId ? `Bem ID: ${assetId}` : "Todas as transferências",
    });

    return new NextResponse(new Uint8Array(exported.buffer), {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="trb-transferencias-${chamber.slug}.${exported.extension}"`,
      },
    });
  }

  return NextResponse.json({ transfers });
}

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

  const parsed = createTransferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para emissão de TRB.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const asset = await prisma.asset.findFirst({
    where: { id: parsed.data.assetId, chamberId },
  });

  if (!asset) {
    return NextResponse.json({ error: "Bem patrimonial não encontrado." }, { status: 404 });
  }

  if (asset.condition === "BAIXADO") {
    return NextResponse.json(
      {
        error: `Não é permitido transferir o bem ${asset.tombamentoNumber} pois encontra-se BAIXADO.`,
        code: "ASSET_DISPOSED_TRANSFER_BLOCKED",
      },
      { status: 409 }
    );
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const fresh = await tx.asset.findFirst({
      where: { id: asset.id, chamberId },
    });
    if (!fresh || fresh.condition === "BAIXADO") {
      return null;
    }

    const trbNumber = await generateNextTrbNumber(chamberId, now.getUTCFullYear(), tx);

    const transfer = await tx.assetTransfer.create({
      data: {
        chamberId,
        assetId: fresh.id,
        trbNumber,
        fromSector: fresh.sector,
        toSector: parsed.data.toSector,
        fromResponsible: fresh.responsibleName,
        toResponsible: parsed.data.toResponsible,
        reason: parsed.data.reason,
        transferredAt: now,
        recordedByUserId: session.userId,
      },
      include: {
        asset: {
          select: {
            id: true,
            tombamentoNumber: true,
            name: true,
            qrCodeToken: true,
          },
        },
      },
    });

    const updatedAsset = await tx.asset.update({
      where: { id: fresh.id },
      data: {
        sector: parsed.data.toSector,
        responsibleName: parsed.data.toResponsible,
      },
    });

    return { transfer, updatedAsset };
  });

  if (!result) {
    return NextResponse.json(
      { error: "Não é permitido transferir bem baixado." },
      { status: 409 }
    );
  }

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "ASSET_TRANSFER_TRB_CREATED",
    entityType: "AssetTransfer",
    entityId: result.transfer.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      trbNumber: result.transfer.trbNumber,
      assetId: result.transfer.assetId,
      tombamentoNumber: result.transfer.asset.tombamentoNumber,
      fromSector: result.transfer.fromSector,
      toSector: result.transfer.toSector,
      fromResponsible: result.transfer.fromResponsible,
      toResponsible: result.transfer.toResponsible,
      reason: result.transfer.reason,
    },
  });

  return NextResponse.json(
    {
      transfer: result.transfer,
      asset: {
        ...result.updatedAsset,
        acquisitionValue: Number(result.updatedAsset.acquisitionValue),
        residualValue: Number(result.updatedAsset.residualValue),
        currentBookValue: Number(result.updatedAsset.currentBookValue),
      },
    },
    { status: 201 }
  );
}

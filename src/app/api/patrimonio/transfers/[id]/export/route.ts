import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { formatCurrencyBRL, formatDateTimeBR } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamber, chamberId } = ctx;
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const rawFormat = searchParams.get("format")?.trim().toLowerCase() ?? "pdf";
  const format: ExportFormat =
    rawFormat === "csv" || rawFormat === "xlsx" || rawFormat === "json" || rawFormat === "pdf"
      ? rawFormat
      : "pdf";

  const transfer = await prisma.assetTransfer.findFirst({
    where: { id, chamberId },
    include: {
      asset: true,
    },
  });

  if (!transfer) {
    return NextResponse.json(
      { error: "Termo de Responsabilidade (TRB) não encontrado." },
      { status: 404 }
    );
  }

  const exported = exportDataset({
    format,
    title: `Termo de Responsabilidade de Bens — ${transfer.trbNumber}`,
    chamberName: chamber.name,
    updatedAtLabel: formatDateTimeBR(transfer.transferredAt),
    columns: [
      { key: "trbNumber", header: "Nº TRB", width: 18 },
      { key: "tombamentoNumber", header: "Tombamento", width: 16 },
      { key: "assetName", header: "Descrição do Bem", width: 32 },
      { key: "bookValueLabel", header: "Valor Contábil", width: 16 },
      { key: "fromSector", header: "Setor Origem", width: 20 },
      { key: "toSector", header: "Setor Destino", width: 20 },
      { key: "fromResponsible", header: "Resp. Anterior", width: 22 },
      { key: "toResponsible", header: "Novo Responsável", width: 22 },
      { key: "reason", header: "Justificativa", width: 28 },
    ],
    rows: [
      {
        trbNumber: transfer.trbNumber,
        tombamentoNumber: transfer.asset.tombamentoNumber,
        assetName: transfer.asset.name,
        bookValueLabel: formatCurrencyBRL(transfer.asset.currentBookValue),
        fromSector: transfer.fromSector,
        toSector: transfer.toSector,
        fromResponsible: transfer.fromResponsible,
        toResponsible: transfer.toResponsible,
        reason: transfer.reason,
      },
    ],
    filtersSummary: `TRB ${transfer.trbNumber} • Tombamento ${transfer.asset.tombamentoNumber}`,
  });

  return new NextResponse(new Uint8Array(exported.buffer), {
    status: 200,
    headers: {
      "Content-Type": exported.contentType,
      "Content-Disposition": `attachment; filename="${transfer.trbNumber}.${exported.extension}"`,
    },
  });
}

import { NextRequest, NextResponse } from "next/server";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { getCurrentChamber } from "@/lib/tenant";
import {
  buildExportPayload,
  formatExportFilename,
  parseTransparencyFilters,
  SUPPORTED_EXPORT_DATASETS,
  type ExportDatasetKey,
} from "@/lib/pntp/queries";

export const dynamic = "force-dynamic";

const ALLOWED_FORMATS: readonly ExportFormat[] = ["csv", "xlsx", "json", "pdf"];

export async function GET(request: NextRequest) {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json(
      { error: "Câmara Municipal não encontrada ou inativa." },
      { status: 404 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const datasetRaw = (sp.get("dataset") ?? "").trim().toLowerCase();
  const formatRaw = (sp.get("format") ?? "csv").trim().toLowerCase();

  if (!(SUPPORTED_EXPORT_DATASETS as readonly string[]).includes(datasetRaw)) {
    return NextResponse.json(
      { error: `Conjunto de dados inválido para exportação: "${datasetRaw}".` },
      { status: 400 }
    );
  }

  if (!(ALLOWED_FORMATS as readonly string[]).includes(formatRaw)) {
    return NextResponse.json(
      { error: `Formato de exportação inválido: "${formatRaw}". Use csv, xlsx, json ou pdf.` },
      { status: 400 }
    );
  }

  const filters = parseTransparencyFilters(sp);
  const payload = await buildExportPayload(
    chamber.id,
    datasetRaw as ExportDatasetKey,
    filters
  );

  const exported = exportDataset({
    format: formatRaw as ExportFormat,
    title: payload.title,
    chamberName: chamber.name,
    updatedAtLabel: payload.updatedAtLabel,
    columns: payload.columns,
    rows: payload.rows,
    filtersSummary: payload.filtersSummary,
  });

  const filename = formatExportFilename(datasetRaw, exported.extension);
  const bodyBytes = new Uint8Array(exported.buffer);

  return new NextResponse(bodyBytes, {
    status: 200,
    headers: {
      "Content-Type": exported.contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Chamber-Id": chamber.id,
    },
  });
}

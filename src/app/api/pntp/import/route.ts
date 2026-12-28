import { NextRequest, NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { extractClientIp } from "@/lib/tenant";
import {
  IMPORTABLE_DATASETS,
  importPntpDataset,
  PntpImportValidationError,
  type ImportableDataset,
} from "@/lib/pntp/importer";

export const dynamic = "force-dynamic";

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5000;

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("transparency:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const rawContentLength = request.headers.get("content-length");
  if (rawContentLength !== null) {
    const contentLength = Number(rawContentLength);
    if (Number.isFinite(contentLength) && contentLength > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { error: "Arquivo ou requisição excede o limite máximo de 10 MB." },
        { status: 413 }
      );
    }
  }

  const contentType = request.headers.get("content-type") ?? "";
  let datasetRaw = "";
  let fileBuffer: Buffer | undefined;
  let filename = "import.csv";
  let rows: Array<Record<string, unknown>> | undefined;

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    datasetRaw = String(formData.get("dataset") ?? "").trim().toLowerCase();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Arquivo CSV ou XLSX obrigatório." },
        { status: 400 }
      );
    }
    if (file.size > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { error: "Arquivo excede o limite máximo de 10 MB." },
        { status: 413 }
      );
    }
    filename = file.name || "import.csv";
    const ab = await file.arrayBuffer();
    fileBuffer = Buffer.from(ab);
  } else {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
    }
    datasetRaw = String(body.dataset ?? "").trim().toLowerCase();
    if (typeof body.csvText === "string") {
      if (Buffer.byteLength(body.csvText, "utf8") > MAX_IMPORT_BYTES) {
        return NextResponse.json(
          { error: "Arquivo excede o limite máximo de 10 MB." },
          { status: 413 }
        );
      }
      fileBuffer = Buffer.from(body.csvText, "utf8");
      filename = String(body.filename ?? "import.csv");
    } else if (Array.isArray(body.rows)) {
      if (body.rows.length > MAX_IMPORT_ROWS) {
        return NextResponse.json(
          { error: "Limite máximo de 5000 linhas por importação JSON." },
          { status: 400 }
        );
      }
      rows = body.rows as Array<Record<string, unknown>>;
    }
  }

  if (!(IMPORTABLE_DATASETS as readonly string[]).includes(datasetRaw)) {
    return NextResponse.json(
      {
        error: `Dataset inválido "${datasetRaw}". Permitidos: ${IMPORTABLE_DATASETS.join(", ")}.`,
      },
      { status: 400 }
    );
  }

  try {
    const result = await importPntpDataset({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      dataset: datasetRaw as ImportableDataset,
      fileBuffer,
      filename,
      rows,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof PntpImportValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    throw err;
  }
}

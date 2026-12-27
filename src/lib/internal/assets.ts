import type {
  AssetCategory,
  AssetCondition,
  AssetType,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { z } from "zod";
import { assertChamberId, prisma } from "@/lib/prisma";
import type { ExportColumn } from "@/lib/export";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";

export type PrismaDbClient = PrismaClient | Prisma.TransactionClient;

export const ASSET_CATEGORIES: readonly AssetCategory[] = [
  "INFORMATICA",
  "MOBILIARIO",
  "AUDIOVISUAL",
  "VEICULO",
  "IMOVEL",
  "EQUIPAMENTO",
] as const;

export const ASSET_TYPES: readonly AssetType[] = ["MOVEL", "IMOVEL"] as const;

export const ASSET_CONDITIONS: readonly AssetCondition[] = [
  "OTIMO",
  "BOM",
  "REGULAR",
  "INSERVIVEL",
  "BAIXADO",
] as const;

export const ASSET_CONDITION_LABELS: Record<AssetCondition, string> = {
  OTIMO: "Ótimo",
  BOM: "Bom",
  REGULAR: "Regular",
  INSERVIVEL: "Inservível",
  BAIXADO: "Baixado",
};

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  INFORMATICA: "Informática",
  MOBILIARIO: "Mobiliário",
  AUDIOVISUAL: "Audiovisual",
  VEICULO: "Veículo",
  IMOVEL: "Imóvel",
  EQUIPAMENTO: "Equipamento",
};

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  MOVEL: "Bem Móvel",
  IMOVEL: "Bem Imóvel",
};

export const INVENTORY_SCAN_STATUSES = ["FOUND", "DIVERGENT", "NOT_FOUND"] as const;
export type InventoryScanStatus = (typeof INVENTORY_SCAN_STATUSES)[number];

/**
 * Gera token QR determinístico por Câmara + Tombamento.
 */
export function buildAssetQrToken(chamberSlug: string, tombamentoNumber: string): string {
  const cleanSlug = chamberSlug.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "-");
  const cleanTag = tombamentoNumber.trim().toUpperCase().replace(/\s+/g, "-");
  return `QR-${cleanSlug}-${cleanTag}`;
}

/**
 * Gera o próximo número sequencial de Termo de Responsabilidade (TRB-YYYY-NNNN).
 */
export async function generateNextTrbNumber(
  chamberIdInput: string,
  year: number = new Date().getUTCFullYear(),
  tx?: PrismaDbClient
): Promise<string> {
  const chamberId = assertChamberId(chamberIdInput);
  const db = tx ?? prisma;
  const prefix = `TRB-${year}-`;

  const existing = await db.assetTransfer.findMany({
    where: {
      chamberId,
      trbNumber: { startsWith: prefix },
    },
    select: { trbNumber: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const suffix = row.trbNumber.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

const rawCreateAssetSchema = z.object({
  tombamentoNumber: z.string().trim().min(2).max(60).optional(),
  assetTag: z.string().trim().min(2).max(60).optional(),
  name: z.string().trim().min(2, "Nome do bem é obrigatório.").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  category: z
    .enum(["INFORMATICA", "MOBILIARIO", "AUDIOVISUAL", "VEICULO", "IMOVEL", "EQUIPAMENTO", "MOVEL"])
    .optional(),
  assetType: z.enum(["MOVEL", "IMOVEL"]).optional(),
  sector: z.string().trim().min(2).max(160).optional(),
  locationSector: z.string().trim().min(2).max(160).optional(),
  responsibleName: z.string().trim().min(2, "Responsável é obrigatório.").max(160),
  acquisitionDate: z.coerce.date(),
  acquisitionValue: z.coerce.number().positive("Valor de aquisição deve ser positivo."),
  residualValue: z.coerce.number().min(0, "Valor residual não pode ser negativo.").default(0),
  usefulLifeMonths: z.coerce
    .number()
    .int()
    .positive("Vida útil (meses) deve ser maior que zero.")
    .max(1200)
    .default(60),
  condition: z.enum(["OTIMO", "BOM", "REGULAR", "INSERVIVEL"]).default("BOM"),
  invoiceNumber: z.string().trim().max(80).optional().nullable(),
  isPublic: z.boolean().default(true),
});

export const createAssetSchema = rawCreateAssetSchema.superRefine((val, ctx) => {
  if (!val.tombamentoNumber && !val.assetTag) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["tombamentoNumber"],
      message: "Número de tombamento (tombamentoNumber / assetTag) é obrigatório.",
    });
  }
  if (!val.sector && !val.locationSector) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["sector"],
      message: "Setor de localização (sector / locationSector) é obrigatório.",
    });
  }
  if (val.residualValue > val.acquisitionValue) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["residualValue"],
      message: "Valor residual não pode exceder o valor de aquisição.",
    });
  }
});

export function normalizeAssetCreateInput(
  parsed: z.infer<typeof createAssetSchema>
): {
  tombamentoNumber: string;
  name: string;
  description: string | null;
  category: AssetCategory;
  assetType: AssetType;
  sector: string;
  responsibleName: string;
  acquisitionDate: Date;
  acquisitionValue: number;
  residualValue: number;
  usefulLifeMonths: number;
  condition: AssetCondition;
  invoiceNumber: string | null;
  isPublic: boolean;
} {
  const tombamentoNumber = (parsed.tombamentoNumber ?? parsed.assetTag ?? "").trim().toUpperCase();
  const sector = (parsed.sector ?? parsed.locationSector ?? "").trim();

  let assetType: AssetType = parsed.assetType ?? "MOVEL";
  let category: AssetCategory = "EQUIPAMENTO";

  if (parsed.category === "IMOVEL") {
    category = "IMOVEL";
    assetType = parsed.assetType ?? "IMOVEL";
  } else if (parsed.category === "MOVEL") {
    category = "EQUIPAMENTO";
    assetType = "MOVEL";
  } else if (parsed.category) {
    category = parsed.category;
    assetType = parsed.assetType ?? "MOVEL";
  } else if (assetType === "IMOVEL") {
    category = "IMOVEL";
  }

  return {
    tombamentoNumber,
    name: parsed.name,
    description: parsed.description ?? null,
    category,
    assetType,
    sector,
    responsibleName: parsed.responsibleName,
    acquisitionDate: parsed.acquisitionDate,
    acquisitionValue: parsed.acquisitionValue,
    residualValue: parsed.residualValue,
    usefulLifeMonths: parsed.usefulLifeMonths,
    condition: parsed.condition,
    invoiceNumber: parsed.invoiceNumber ?? null,
    isPublic: parsed.isPublic,
  };
}

export const updateAssetSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  category: z.enum(["INFORMATICA", "MOBILIARIO", "AUDIOVISUAL", "VEICULO", "IMOVEL", "EQUIPAMENTO"]).optional(),
  assetType: z.enum(["MOVEL", "IMOVEL"]).optional(),
  sector: z.string().trim().min(2).max(160).optional(),
  locationSector: z.string().trim().min(2).max(160).optional(),
  responsibleName: z.string().trim().min(2).max(160).optional(),
  residualValue: z.coerce.number().min(0).optional(),
  usefulLifeMonths: z.coerce.number().int().positive().max(1200).optional(),
  condition: z.enum(["OTIMO", "BOM", "REGULAR", "INSERVIVEL"]).optional(),
  invoiceNumber: z.string().trim().max(80).optional().nullable(),
  isPublic: z.boolean().optional(),
});

export const createTransferSchema = z.object({
  assetId: z.string().trim().min(1, "Bem patrimonial é obrigatório."),
  toSector: z.string().trim().min(2, "Setor de destino é obrigatório.").max(160),
  toResponsible: z.string().trim().min(2, "Novo responsável é obrigatório.").max(160),
  reason: z.string().trim().min(3, "Justificativa da transferência é obrigatória.").max(1000),
});

export const disposeAssetSchema = z.object({
  disposalReason: z.string().trim().min(5, "Motivo da baixa deve ter ao menos 5 caracteres.").max(1000),
  disposalAct: z
    .string()
    .trim()
    .min(3, "Ato/Laudo ou Boletim de Ocorrência (disposalAct) é obrigatório.")
    .max(200),
});

export const createInventoryCampaignSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).default(new Date().getUTCFullYear()),
  title: z.string().trim().min(4, "Título da campanha é obrigatório.").max(200),
});

export const inventoryCheckSchema = z
  .object({
    campaignId: z.string().trim().min(1, "Campanha de inventário é obrigatória."),
    qrCodeToken: z.string().trim().optional(),
    tombamentoNumber: z.string().trim().optional(),
    assetTag: z.string().trim().optional(),
    assetId: z.string().trim().optional(),
    status: z.enum(["FOUND", "DIVERGENT", "NOT_FOUND"]).optional(),
    found: z.boolean().optional(),
    observedCondition: z.enum(["OTIMO", "BOM", "REGULAR", "INSERVIVEL", "BAIXADO"]).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (!val.qrCodeToken && !val.tombamentoNumber && !val.assetTag && !val.assetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["qrCodeToken"],
        message: "Informe o código QR, tombamento ou ID do bem.",
      });
    }
  });

export function deriveInventoryScanStatus(item: {
  found: boolean;
  notes?: string | null;
}): InventoryScanStatus {
  if (!item.found) return "NOT_FOUND";
  if (item.notes && item.notes.startsWith("[DIVERGENT]")) return "DIVERGENT";
  return "FOUND";
}

export function buildInventoryItemFields(params: {
  status?: InventoryScanStatus;
  found?: boolean;
  observedCondition?: AssetCondition | null;
  assetCondition: AssetCondition;
  notes?: string | null;
}): {
  scanStatus: InventoryScanStatus;
  found: boolean;
  observedCondition: AssetCondition | null;
  notes: string | null;
} {
  let scanStatus: InventoryScanStatus;
  if (params.status) {
    scanStatus = params.status;
  } else if (params.found === false) {
    scanStatus = "NOT_FOUND";
  } else {
    scanStatus = "FOUND";
  }

  const rawNotes = params.notes?.trim() ?? "";
  if (scanStatus === "NOT_FOUND") {
    return {
      scanStatus,
      found: false,
      observedCondition: null,
      notes: rawNotes ? `[NOT_FOUND] ${rawNotes}` : "[NOT_FOUND] Bem não localizado na conferência.",
    };
  }

  if (scanStatus === "DIVERGENT") {
    return {
      scanStatus,
      found: true,
      observedCondition: params.observedCondition ?? params.assetCondition,
      notes: rawNotes ? `[DIVERGENT] ${rawNotes}` : "[DIVERGENT] Divergência de localização ou conservação registrada.",
    };
  }

  return {
    scanStatus,
    found: true,
    observedCondition: params.observedCondition ?? params.assetCondition,
    notes: rawNotes || "Conferido em conformidade via QR Code.",
  };
}

export const ASSET_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "tombamentoNumber", header: "Tombamento", width: 16 },
  { key: "qrCodeToken", header: "Token QR", width: 28 },
  { key: "name", header: "Descrição do Bem", width: 38 },
  { key: "assetTypeLabel", header: "Tipo", width: 14 },
  { key: "categoryLabel", header: "Categoria", width: 16 },
  { key: "sector", header: "Setor", width: 22 },
  { key: "responsibleName", header: "Responsável", width: 24 },
  { key: "acquisitionDateLabel", header: "Aquisição", width: 14 },
  { key: "acquisitionValueLabel", header: "Valor Aquisição", width: 18 },
  { key: "currentBookValueLabel", header: "Valor Contábil", width: 18 },
  { key: "conditionLabel", header: "Estado", width: 14 },
];

export const TRB_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "trbNumber", header: "Nº TRB", width: 18 },
  { key: "tombamentoNumber", header: "Tombamento", width: 16 },
  { key: "assetName", header: "Bem Patrimonial", width: 34 },
  { key: "fromSector", header: "Setor Origem", width: 20 },
  { key: "toSector", header: "Setor Destino", width: 20 },
  { key: "fromResponsible", header: "Resp. Anterior", width: 22 },
  { key: "toResponsible", header: "Novo Responsável", width: 22 },
  { key: "reason", header: "Justificativa", width: 30 },
  { key: "transferredAtLabel", header: "Data Transferência", width: 18 },
];

export function formatAssetExportRow(asset: {
  tombamentoNumber: string;
  qrCodeToken: string;
  name: string;
  assetType: AssetType;
  category: AssetCategory;
  sector: string;
  responsibleName: string;
  acquisitionDate: Date;
  acquisitionValue: Prisma.Decimal | number | string;
  currentBookValue: Prisma.Decimal | number | string;
  condition: AssetCondition;
}) {
  return {
    tombamentoNumber: asset.tombamentoNumber,
    qrCodeToken: asset.qrCodeToken,
    name: asset.name,
    assetTypeLabel: ASSET_TYPE_LABELS[asset.assetType],
    categoryLabel: ASSET_CATEGORY_LABELS[asset.category],
    sector: asset.sector,
    responsibleName: asset.responsibleName,
    acquisitionDateLabel: formatDateBR(asset.acquisitionDate),
    acquisitionValueLabel: formatCurrencyBRL(asset.acquisitionValue),
    currentBookValueLabel: formatCurrencyBRL(asset.currentBookValue),
    conditionLabel: ASSET_CONDITION_LABELS[asset.condition],
  };
}

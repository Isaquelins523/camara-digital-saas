import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Permission } from "@/lib/rbac";

/**
 * Motor seguro de armazenamento local de arquivos (Server-only).
 * NUNCA importar este módulo em Client Components.
 */

export const UPLOAD_CATEGORIES = [
  "chamber-logo",
  "councilor-photo",
  "proposition-pdf",
  "minutes-pdf",
  "opinion-pdf",
  "act-pdf",
  "procurement-pdf",
  "contract-pdf",
  "fiscal-pdf",
  "fuel-receipt",
  "news-cover",
  "organic-law-pdf",
  "internal-regiment-pdf",
] as const;

export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];

export type DetectedFileType = "png" | "jpg" | "webp" | "pdf";

export interface VerifiedFileSignature {
  type: DetectedFileType;
  ext: "png" | "jpg" | "webp" | "pdf";
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
}

export interface UploadCategoryRule {
  allowedTypes: readonly DetectedFileType[];
  maxBytes: number;
  isPublic: boolean;
  allowedPermissions: readonly Permission[];
}

const MB = 1024 * 1024;
export const MAX_UPLOAD_REQUEST_BYTES = 15 * MB;

const LEGISLATIVE_UPLOAD_PERMISSIONS: readonly Permission[] = [
  "legislative:protocol",
  "legislative:triage",
  "legislative:agenda_manage",
  "plenary:minutes_finalize",
];

export const UPLOAD_CATEGORY_RULES: Record<UploadCategory, UploadCategoryRule> = {
  "chamber-logo": {
    allowedTypes: ["png", "jpg", "webp"],
    maxBytes: 2 * MB,
    isPublic: true,
    allowedPermissions: ["chamber:manage", "users:manage"],
  },
  "councilor-photo": {
    allowedTypes: ["png", "jpg", "webp"],
    maxBytes: 3 * MB,
    isPublic: true,
    allowedPermissions: ["chamber:manage", "users:manage"],
  },
  "proposition-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: LEGISLATIVE_UPLOAD_PERMISSIONS,
  },
  "minutes-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: LEGISLATIVE_UPLOAD_PERMISSIONS,
  },
  "opinion-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: LEGISLATIVE_UPLOAD_PERMISSIONS,
  },
  "act-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: LEGISLATIVE_UPLOAD_PERMISSIONS,
  },
  "procurement-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: ["transparency:manage"],
  },
  "contract-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: ["transparency:manage"],
  },
  "fiscal-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: ["transparency:manage"],
  },
  "fuel-receipt": {
    allowedTypes: ["png", "jpg", "webp", "pdf"],
    maxBytes: 5 * MB,
    isPublic: false,
    allowedPermissions: ["fleet:manage"],
  },
  "news-cover": {
    allowedTypes: ["png", "jpg", "webp"],
    maxBytes: 3 * MB,
    isPublic: true,
    allowedPermissions: ["chamber:manage", "transparency:manage", "legislative:protocol"],
  },
  "organic-law-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: ["chamber:manage"],
  },
  "internal-regiment-pdf": {
    allowedTypes: ["pdf"],
    maxBytes: 10 * MB,
    isPublic: true,
    allowedPermissions: ["chamber:manage"],
  },
};

export const CHAMBER_ID_SEGMENT_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
export const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|pdf)$/;

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export type UploadErrorCode =
  | "INVALID_CATEGORY"
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "INVALID_MAGIC_BYTES"
  | "DISALLOWED_FILE_TYPE"
  | "INVALID_PATH_SEGMENT"
  | "PATH_TRAVERSAL";

export class UploadValidationError extends Error {
  readonly status: 400 | 413;
  readonly code: UploadErrorCode;

  constructor(message: string, code: UploadErrorCode, status: 400 | 413 = 400) {
    super(message);
    this.name = "UploadValidationError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Resolve dinamicamente o diretório raiz de uploads a cada chamada (nunca em cache global),
 * permitindo override por `process.env.UPLOADS_DIR` em produção e nos testes.
 */
export function getUploadsDir(): string {
  const configured = process.env.UPLOADS_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), "uploads");
}

export function isValidUploadCategory(value: string): value is UploadCategory {
  return (UPLOAD_CATEGORIES as readonly string[]).includes(value);
}

export function isValidChamberIdSegment(chamberId: string): boolean {
  return CHAMBER_ID_SEGMENT_REGEX.test(chamberId);
}

export function isValidSafeFilename(filename: string): boolean {
  return SAFE_FILENAME_REGEX.test(filename);
}

export function getUploadCategoryRule(category: UploadCategory): UploadCategoryRule {
  return UPLOAD_CATEGORY_RULES[category];
}

export function getMimeTypeFromFilename(filename: string): string | null {
  if (!isValidSafeFilename(filename)) return null;
  const ext = path.extname(filename).toLowerCase();
  return EXT_TO_MIME[ext] ?? null;
}

/**
 * Verifica exclusivamente os magic bytes reais no Buffer (PNG, JPEG, WEBP, PDF).
 * Rejeita arquivos vazios, SVG, HTML, scripts e quaisquer outros payloads.
 */
export function detectFileMagicBytes(buffer: Buffer): VerifiedFileSignature | null {
  if (buffer.byteLength === 0) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { type: "png", ext: "png", mimeType: "image/png" };
  }

  // JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { type: "jpg", ext: "jpg", mimeType: "image/jpeg" };
  }

  // WEBP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { type: "webp", ext: "webp", mimeType: "image/webp" };
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { type: "pdf", ext: "pdf", mimeType: "application/pdf" };
  }

  return null;
}

export function validateUploadBuffer(
  category: UploadCategory,
  buffer: Buffer
): VerifiedFileSignature {
  const rule = UPLOAD_CATEGORY_RULES[category];

  if (buffer.byteLength === 0) {
    throw new UploadValidationError(
      "Arquivo vazio (0 bytes) não é permitido.",
      "EMPTY_FILE",
      400
    );
  }

  if (buffer.byteLength > rule.maxBytes) {
    const maxMb = (rule.maxBytes / MB).toFixed(0);
    throw new UploadValidationError(
      `Arquivo excede o limite máximo de ${maxMb} MB para a categoria ${category}.`,
      "FILE_TOO_LARGE",
      413
    );
  }

  const detected = detectFileMagicBytes(buffer);
  if (!detected) {
    throw new UploadValidationError(
      "Assinatura de arquivo (magic bytes) inválida ou não suportada.",
      "INVALID_MAGIC_BYTES",
      400
    );
  }

  if (!rule.allowedTypes.includes(detected.type)) {
    throw new UploadValidationError(
      `Tipo de arquivo '${detected.ext}' não permitido para a categoria ${category}.`,
      "DISALLOWED_FILE_TYPE",
      400
    );
  }

  return detected;
}

export function generateSafeFilename(ext: VerifiedFileSignature["ext"]): string {
  const randomHex = crypto.randomBytes(8).toString("hex");
  return `${Date.now()}-${randomHex}.${ext}`;
}

export function buildUploadUrl(
  chamberId: string,
  category: UploadCategory,
  filename: string
): string {
  return `/api/uploads/${chamberId}/${category}/${filename}`;
}

export interface ParsedLocalUploadUrl {
  chamberId: string;
  category: UploadCategory;
  filename: string;
}

/**
 * Faz o parse estrito de URLs locais `/api/uploads/<chamberId>/<category>/<filename>`.
 * Retorna `null` para URLs externas, inválidas ou com tentativa de traversal.
 */
export function parseLocalUploadUrl(
  url: string | null | undefined,
  expectedChamberId?: string
): ParsedLocalUploadUrl | null {
  if (!url) return null;
  const trimmed = url.trim();
  const prefix = "/api/uploads/";
  if (!trimmed.startsWith(prefix)) return null;

  const rest = trimmed.slice(prefix.length);
  const parts = rest.split("/");
  if (parts.length !== 3) return null;

  const [chamberId, category, filename] = parts;
  if (!chamberId || !category || !filename) return null;
  if (!isValidChamberIdSegment(chamberId)) return null;
  if (!isValidUploadCategory(category)) return null;
  if (!isValidSafeFilename(filename)) return null;
  if (expectedChamberId && chamberId !== expectedChamberId) return null;

  return { chamberId, category, filename };
}

/**
 * Resolve e valida o caminho em disco garantindo contenção estrita dentro de `getUploadsDir()`.
 */
export function resolveUploadPath(
  chamberId: string,
  category: string,
  filename: string
): {
  rootDir: string;
  categoryDir: string;
  filePath: string;
  category: UploadCategory;
} {
  if (!isValidChamberIdSegment(chamberId)) {
    throw new UploadValidationError(
      "Identificador de Câmara inválido.",
      "INVALID_PATH_SEGMENT",
      400
    );
  }
  if (!isValidUploadCategory(category)) {
    throw new UploadValidationError(
      "Categoria de upload inválida.",
      "INVALID_CATEGORY",
      400
    );
  }
  if (!isValidSafeFilename(filename)) {
    throw new UploadValidationError(
      "Nome de arquivo inválido.",
      "INVALID_PATH_SEGMENT",
      400
    );
  }

  const rootDir = path.resolve(getUploadsDir());
  const categoryDir = path.resolve(rootDir, chamberId, category);
  const filePath = path.resolve(categoryDir, filename);

  if (
    !categoryDir.startsWith(rootDir + path.sep) ||
    !filePath.startsWith(categoryDir + path.sep)
  ) {
    throw new UploadValidationError(
      "Caminho fora do diretório de uploads.",
      "PATH_TRAVERSAL",
      400
    );
  }

  return { rootDir, categoryDir, filePath, category };
}

export interface SaveUploadFileInput {
  chamberId: string;
  category: UploadCategory;
  buffer: Buffer;
}

export interface SavedUploadFile {
  url: string;
  filename: string;
  mimeType: VerifiedFileSignature["mimeType"];
  sizeBytes: number;
  category: UploadCategory;
  diskPath: string;
}

/**
 * Valida magic bytes/tamanho, gera nome seguro derivado da assinatura real
 * e grava atomicamente via arquivo temporário + rename.
 */
export async function saveUploadFile(
  input: SaveUploadFileInput
): Promise<SavedUploadFile> {
  const { chamberId, category, buffer } = input;
  const verified = validateUploadBuffer(category, buffer);
  const filename = generateSafeFilename(verified.ext);
  const { categoryDir, filePath } = resolveUploadPath(chamberId, category, filename);

  await fs.mkdir(categoryDir, { recursive: true });

  const tempPath = path.join(
    categoryDir,
    `.tmp-${crypto.randomBytes(8).toString("hex")}-${filename}`
  );

  try {
    await fs.writeFile(tempPath, buffer, { mode: 0o644 });
    await fs.rename(tempPath, filePath);
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    throw error;
  }

  return {
    url: buildUploadUrl(chamberId, category, filename),
    filename,
    mimeType: verified.mimeType,
    sizeBytes: buffer.byteLength,
    category,
    diskPath: filePath,
  };
}

export interface ReadUploadFileResult {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  filename: string;
  category: UploadCategory;
  isPublic: boolean;
}

/**
 * Lê arquivo de upload com validação estrita de segmentos, prefixo de diretório e lstat (bloqueando symlinks).
 * Retorna `null` se o arquivo não existir ou não for um arquivo regular.
 */
export async function readUploadFile(input: {
  chamberId: string;
  category: string;
  filename: string;
}): Promise<ReadUploadFileResult | null> {
  const { filePath, category } = resolveUploadPath(
    input.chamberId,
    input.category,
    input.filename
  );

  let stat;
  try {
    stat = await fs.lstat(filePath);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT" || err.code === "ENOTDIR") {
      return null;
    }
    throw error;
  }

  if (stat.isSymbolicLink() || !stat.isFile()) {
    return null;
  }

  const mimeType = getMimeTypeFromFilename(input.filename);
  if (!mimeType) {
    return null;
  }

  const buffer = await fs.readFile(filePath);
  const rule = UPLOAD_CATEGORY_RULES[category];

  return {
    buffer,
    mimeType,
    sizeBytes: buffer.byteLength,
    filename: input.filename,
    category,
    isPublic: rule.isPublic,
  };
}

/**
 * Exclui com segurança um arquivo pertencente ao chamberId informado (ignora ENOENT).
 */
export async function deleteUploadFile(
  chamberId: string,
  category: string,
  filename: string
): Promise<boolean> {
  const { filePath } = resolveUploadPath(chamberId, category, filename);

  try {
    const stat = await fs.lstat(filePath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return false;
    }
    await fs.unlink(filePath);
    return true;
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT" || err.code === "ENOTDIR") {
      return false;
    }
    throw error;
  }
}

/**
 * Se `url` for um upload local pertencente a `chamberId`, exclui o arquivo com segurança.
 * Ignora URLs externas, nulas, de outras Câmaras ou arquivos inexistentes.
 */
export async function deleteLocalUploadIfOwned(
  url: string | null | undefined,
  chamberId: string
): Promise<boolean> {
  const parsed = parseLocalUploadUrl(url, chamberId);
  if (!parsed) return false;
  return deleteUploadFile(parsed.chamberId, parsed.category, parsed.filename);
}

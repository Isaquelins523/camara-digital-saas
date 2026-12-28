import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const MAX_STACK_LENGTH = 8000;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_SANITIZE_DEPTH = 5;

const SENSITIVE_KEY_ANYWHERE_PATTERN =
  /(?:password|senha|secret|authorization|cookie|token)/i;
const SENSITIVE_BOUNDARY_KEY_PATTERN =
  /(?:^|[_-])(?:pin(?:hash|code)?|cpf)(?:$|[_-])/i;
const SENSITIVE_CAMEL_KEY_PATTERN =
  /(?:^(?:pin|Pin|PIN|cpf|Cpf|CPF)|[a-z0-9](?:Pin|Cpf))(?:[A-Z0-9_-]|$)/;

function isSensitiveKey(key: string): boolean {
  return (
    SENSITIVE_KEY_ANYWHERE_PATTERN.test(key) ||
    SENSITIVE_BOUNDARY_KEY_PATTERN.test(key) ||
    SENSITIVE_CAMEL_KEY_PATTERN.test(key)
  );
}

const CPF_PATTERN = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g;
const POSTGRES_URI_PATTERN = /(postgres(?:ql)?:\/\/[^:\s/]+:)[^@\s]+(@)/gi;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?\b/g;

const TEXT_SENSITIVE_KEY =
  "(?:[a-z0-9_-]*(?:password|senha|secret|authorization|cookie|token)[a-z0-9_-]*|(?:[a-z0-9_-]*[_-])?pin(?:hash|code)?)";
const CAMEL_PIN_KEY = "[a-z0-9_-]*[a-z0-9]Pin(?:Hash|Code)?";

function buildSensitivePairPatterns(keyPattern: string, flags: string) {
  return {
    escapedDouble: new RegExp(
      `((?:\\\\["'])?\\b${keyPattern}\\b(?:\\\\["'])?\\s*[:=]\\s*\\\\")((?:\\\\\\\\|\\\\[^\\\\"]|[^\\\\"])*)(\\\\")`,
      flags
    ),
    escapedSingle: new RegExp(
      `((?:\\\\["'])?\\b${keyPattern}\\b(?:\\\\["'])?\\s*[:=]\\s*\\\\')((?:\\\\\\\\|\\\\[^\\\\']|[^\\\\'])*)(\\\\')`,
      flags
    ),
    quoted: new RegExp(
      `(["']?\\b${keyPattern}\\b["']?\\s*[:=]\\s*)(["'])(?:\\\\[\\s\\S]|(?!\\2)[^\\\\])*\\2`,
      flags
    ),
    unquoted: new RegExp(
      `(\\b${keyPattern}\\b\\s*[:=]\\s*)(?!\\[(?:JWT_)?REDACTED\\]|Bearer\\b)([^\\s,;'"}\\]]+)`,
      flags
    ),
  };
}

const GENERAL_PAIR_PATTERNS = buildSensitivePairPatterns(TEXT_SENSITIVE_KEY, "gi");
const CAMEL_PIN_PAIR_PATTERNS = buildSensitivePairPatterns(CAMEL_PIN_KEY, "g");

export interface CaptureServerErrorInput {
  requestId?: string | null;
  chamberId?: string | null;
  userId?: string | null;
  route?: string | null;
  statusCode?: number | null;
  error: unknown;
  metadata?: Record<string, unknown>;
}

/**
 * Mascara dados sensíveis (LGPD) em textos livres antes de gravar logs ou eventos de erro.
 */
export function sanitizeSensitiveText(text: string): string {
  if (typeof text !== "string" || text.length === 0) {
    return "";
  }

  let result = text.replace(POSTGRES_URI_PATTERN, "$1[REDACTED]$2");
  const hasPairDelimiter = result.includes(":") || result.includes("=");

  if (hasPairDelimiter) {
    result = result
      .replace(GENERAL_PAIR_PATTERNS.escapedDouble, "$1[REDACTED]$3")
      .replace(GENERAL_PAIR_PATTERNS.escapedSingle, "$1[REDACTED]$3")
      .replace(CAMEL_PIN_PAIR_PATTERNS.escapedDouble, "$1[REDACTED]$3")
      .replace(CAMEL_PIN_PAIR_PATTERNS.escapedSingle, "$1[REDACTED]$3")
      .replace(GENERAL_PAIR_PATTERNS.quoted, "$1$2[REDACTED]$2")
      .replace(CAMEL_PIN_PAIR_PATTERNS.quoted, "$1$2[REDACTED]$2");
  }

  result = result
    .replace(BEARER_PATTERN, "Bearer [REDACTED]")
    .replace(JWT_PATTERN, "[JWT_REDACTED]");

  if (hasPairDelimiter) {
    result = result
      .replace(GENERAL_PAIR_PATTERNS.unquoted, "$1[REDACTED]")
      .replace(CAMEL_PIN_PAIR_PATTERNS.unquoted, "$1[REDACTED]");
  }

  return result.replace(CPF_PATTERN, "***.***.***-**");
}

function sanitizeValue(
  value: unknown,
  depth: number,
  seen: WeakSet<object>
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === "string") {
    return sanitizeSensitiveText(value);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (value instanceof Error) {
    return {
      name: sanitizeSensitiveText(value.name || "Error"),
      message: sanitizeSensitiveText(value.message || "Erro interno"),
      stack: value.stack
        ? sanitizeSensitiveText(value.stack).slice(0, MAX_STACK_LENGTH)
        : undefined,
    };
  }

  if (depth >= MAX_SANITIZE_DEPTH) {
    return "[TRUNCATED]";
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return "[CIRCULAR]";
    }
    seen.add(value);
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1, seen));
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[CIRCULAR]";
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = sanitizeValue(entry, depth + 1, seen);
      }
    }
    return out;
  }

  return String(value);
}

/**
 * Sanitiza objetos de contexto para emissão em logs estruturados JSON (LGPD-safe).
 */
export function sanitizeLogContext(
  context?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!context || typeof context !== "object") {
    return undefined;
  }
  const seen = new WeakSet<object>();
  const sanitized = sanitizeValue(context, 0, seen);
  if (sanitized && typeof sanitized === "object" && !Array.isArray(sanitized)) {
    return sanitized as Record<string, unknown>;
  }
  return undefined;
}

function emitLog(
  level: "info" | "warn" | "error",
  event: string,
  context?: Record<string, unknown>
): void {
  const sanitizedContext = sanitizeLogContext(context);
  const payload = {
    level,
    timestamp: new Date().toISOString(),
    event: sanitizeSensitiveText(event) || "event",
    ...(sanitizedContext ?? {}),
  };

  let line: string;
  try {
    line = JSON.stringify(payload);
  } catch {
    line = JSON.stringify({
      level,
      timestamp: new Date().toISOString(),
      event: sanitizeSensitiveText(event) || "event",
      serializationError: true,
    });
  }

  if (level === "info") {
    console.info(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.error(line);
  }
}

export function logInfo(event: string, context?: Record<string, unknown>): void {
  emitLog("info", event, context);
}

export function logWarn(event: string, context?: Record<string, unknown>): void {
  emitLog("warn", event, context);
}

export function logError(event: string, context?: Record<string, unknown>): void {
  emitLog("error", event, context);
}

function extractErrorDetails(error: unknown): {
  errorName: string;
  message: string;
  stack: string | null;
} {
  if (error instanceof Error) {
    const cleanName = sanitizeSensitiveText(error.name || "Error").slice(0, 160);
    const cleanMessage = sanitizeSensitiveText(error.message || "").trim();
    const cleanStack = error.stack
      ? sanitizeSensitiveText(error.stack).slice(0, MAX_STACK_LENGTH)
      : null;

    return {
      errorName: cleanName || "Error",
      message: (cleanMessage || "Erro interno não especificado").slice(
        0,
        MAX_MESSAGE_LENGTH
      ),
      stack: cleanStack,
    };
  }

  if (typeof error === "string") {
    const cleanMessage = sanitizeSensitiveText(error).trim();
    return {
      errorName: "Error",
      message: (cleanMessage || "Erro interno não especificado").slice(
        0,
        MAX_MESSAGE_LENGTH
      ),
      stack: null,
    };
  }

  if (typeof error === "object" && error !== null) {
    const errObj = error as { name?: unknown; message?: unknown; stack?: unknown };
    const cleanName =
      typeof errObj.name === "string"
        ? sanitizeSensitiveText(errObj.name).slice(0, 160)
        : "Error";
    const cleanMessage =
      typeof errObj.message === "string"
        ? sanitizeSensitiveText(errObj.message).trim()
        : "";
    const cleanStack =
      typeof errObj.stack === "string"
        ? sanitizeSensitiveText(errObj.stack).slice(0, MAX_STACK_LENGTH)
        : null;

    return {
      errorName: cleanName || "Error",
      message: (cleanMessage || "Erro interno não especificado").slice(
        0,
        MAX_MESSAGE_LENGTH
      ),
      stack: cleanStack,
    };
  }

  return {
    errorName: "Error",
    message: "Erro interno não especificado",
    stack: null,
  };
}

/**
 * Persiste erro de servidor em SystemErrorEvent de forma resiliente (jamais lança exceção).
 */
export async function captureServerError(
  input: CaptureServerErrorInput
): Promise<string | null> {
  try {
    const { errorName, message, stack } = extractErrorDetails(input.error);
    const cleanRoute = input.route
      ? sanitizeSensitiveText(input.route).slice(0, 500)
      : null;
    const cleanRequestId =
      typeof input.requestId === "string" && input.requestId.trim().length > 0
        ? input.requestId.trim().slice(0, 128)
        : null;
    const cleanChamberId =
      typeof input.chamberId === "string" && input.chamberId.trim().length > 0
        ? input.chamberId.trim()
        : null;
    const cleanUserId =
      typeof input.userId === "string" && input.userId.trim().length > 0
        ? input.userId.trim()
        : null;
    const sanitizedMetadata = sanitizeLogContext(input.metadata);

    const created = await prisma.systemErrorEvent.create({
      data: {
        source: "SERVER",
        requestId: cleanRequestId,
        chamberId: cleanChamberId,
        userId: cleanUserId,
        route: cleanRoute,
        statusCode: typeof input.statusCode === "number" ? input.statusCode : null,
        errorName,
        message,
        stack,
        metadataJson: sanitizedMetadata as Prisma.InputJsonValue | undefined,
      },
      select: { id: true },
    });

    return created.id;
  } catch (persistError) {
    emitLog("error", "observability.capture_server_error_failed", {
      route: input.route ?? null,
      requestId: input.requestId ?? null,
      persistError,
    });
    return null;
  }
}

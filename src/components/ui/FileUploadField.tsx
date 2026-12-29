"use client";

import React, { useId, useRef, useState } from "react";
import Image from "next/image";
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  ImageIcon,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type ClientUploadCategory =
  | "chamber-logo"
  | "councilor-photo"
  | "proposition-pdf"
  | "minutes-pdf"
  | "opinion-pdf"
  | "act-pdf"
  | "procurement-pdf"
  | "contract-pdf"
  | "fiscal-pdf"
  | "fuel-receipt"
  | "news-cover"
  | "organic-law-pdf"
  | "internal-regiment-pdf";

interface CategoryClientMeta {
  accept: string;
  maxMb: number;
  allowedMimes: readonly string[];
  allowedExts: readonly string[];
  formatsLabel: string;
  defaultIsPdfOnly: boolean;
}

const CATEGORY_CLIENT_META: Record<ClientUploadCategory, CategoryClientMeta> = {
  "chamber-logo": {
    accept: "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp",
    maxMb: 2,
    allowedMimes: ["image/png", "image/jpeg", "image/webp"],
    allowedExts: [".png", ".jpg", ".jpeg", ".webp"],
    formatsLabel: "PNG, JPG ou WEBP",
    defaultIsPdfOnly: false,
  },
  "councilor-photo": {
    accept: "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp",
    maxMb: 3,
    allowedMimes: ["image/png", "image/jpeg", "image/webp"],
    allowedExts: [".png", ".jpg", ".jpeg", ".webp"],
    formatsLabel: "PNG, JPG ou WEBP",
    defaultIsPdfOnly: false,
  },
  "proposition-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "minutes-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "opinion-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "act-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "procurement-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "contract-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "fiscal-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "fuel-receipt": {
    accept: "image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf",
    maxMb: 5,
    allowedMimes: ["image/png", "image/jpeg", "image/webp", "application/pdf"],
    allowedExts: [".png", ".jpg", ".jpeg", ".webp", ".pdf"],
    formatsLabel: "PNG, JPG, WEBP ou PDF",
    defaultIsPdfOnly: false,
  },
  "news-cover": {
    accept: "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp",
    maxMb: 3,
    allowedMimes: ["image/png", "image/jpeg", "image/webp"],
    allowedExts: [".png", ".jpg", ".jpeg", ".webp"],
    formatsLabel: "PNG, JPG ou WEBP",
    defaultIsPdfOnly: false,
  },
  "organic-law-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
  "internal-regiment-pdf": {
    accept: "application/pdf,.pdf",
    maxMb: 10,
    allowedMimes: ["application/pdf"],
    allowedExts: [".pdf"],
    formatsLabel: "PDF",
    defaultIsPdfOnly: true,
  },
};

export interface FileUploadFieldProps {
  category: ClientUploadCategory;
  value: string | null;
  onChange: (url: string | null) => void;
  entityId?: string;
  label: string;
  hint?: string;
  accept?: string;
  maxSizeMb?: number;
  disabled?: boolean;
  previewVariant?: "logo" | "avatar" | "document";
  className?: string;
}

function isPdfUrl(url: string): boolean {
  const clean = url.split("?")[0]?.toLowerCase() ?? "";
  return clean.endsWith(".pdf");
}

function formatSizeMb(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileUploadField({
  category,
  value,
  onChange,
  entityId,
  label,
  hint,
  accept,
  maxSizeMb,
  disabled = false,
  previewVariant,
  className,
}: FileUploadFieldProps) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const statusId = `${inputId}-status`;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const meta = CATEGORY_CLIENT_META[category];
  const resolvedAccept = accept ?? meta.accept;
  const resolvedMaxMb = maxSizeMb ?? meta.maxMb;
  const maxBytes = resolvedMaxMb * 1024 * 1024;

  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const trimmedValue = typeof value === "string" ? value.trim() : "";
  const hasValue = trimmedValue.length > 0;
  const isPdf = hasValue ? isPdfUrl(trimmedValue) : meta.defaultIsPdfOnly;

  const resolvedVariant =
    previewVariant ??
    (category === "councilor-photo"
      ? "avatar"
      : category === "chamber-logo"
        ? "logo"
        : "document");

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Permite reenviar o mesmo arquivo depois se desejar
    event.target.value = "";
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);

    if (file.size === 0) {
      setErrorMessage("O arquivo selecionado está vazio (0 bytes).");
      return;
    }

    if (file.size > maxBytes) {
      setErrorMessage(
        `O arquivo (${formatSizeMb(file.size)}) excede o limite de ${resolvedMaxMb} MB.`
      );
      return;
    }

    const lowerName = file.name.toLowerCase();
    const hasValidExt = meta.allowedExts.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = !file.type || meta.allowedMimes.includes(file.type.toLowerCase());
    if (!hasValidExt || !hasValidMime) {
      setErrorMessage(`Formato não permitido. Envie apenas: ${meta.formatsLabel}.`);
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", category);
      if (entityId && entityId.trim().length > 0) {
        formData.append("entityId", entityId.trim());
      }

      const chamberParam =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("chamber")?.trim()
          : null;
      const uploadUrl = chamberParam
        ? `/api/uploads?chamber=${encodeURIComponent(chamberParam)}`
        : "/api/uploads";

      const response = await fetch(uploadUrl, {
        method: "POST",
        body: formData,
      });

      const data = (await response.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        sizeBytes?: number;
      };

      if (!response.ok || !data.url) {
        setErrorMessage(
          data.error || "Não foi possível concluir o envio do arquivo. Verifique o formato."
        );
        return;
      }

      onChange(data.url);
      setStatusMessage(
        `Arquivo enviado com sucesso${data.sizeBytes ? ` (${formatSizeMb(data.sizeBytes)})` : ""}.`
      );
    } catch {
      setErrorMessage("Falha de comunicação ao enviar o arquivo. Tente novamente.");
    } finally {
      setUploading(false);
    }
  }

  function handleRemove() {
    setErrorMessage(null);
    setStatusMessage("Arquivo removido da seleção.");
    onChange(null);
  }

  function triggerPicker() {
    if (disabled || uploading) return;
    fileInputRef.current?.click();
  }

  return (
    <div className={cn("space-y-2", className)}>
      <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
        {label}
      </label>

      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        accept={resolvedAccept}
        disabled={disabled || uploading}
        aria-describedby={errorMessage ? errorId : hint ? hintId : undefined}
        onChange={handleFileSelect}
        className="sr-only"
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm">
        {/* Pré-visualização segura (nunca renderiza <Image src="" />) */}
        {hasValue ? (
          isPdf ? (
            <a
              href={trimmedValue}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-civic-200 bg-civic-50 px-3 py-2 text-xs font-bold text-civic-900 transition-colors hover:bg-civic-100"
            >
              <FileText className="h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
              <span>Abrir PDF enviado</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <a
              href={trimmedValue}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir imagem em nova aba"
              className={cn(
                "relative flex shrink-0 items-center justify-center overflow-hidden border border-line bg-surface-muted",
                resolvedVariant === "avatar"
                  ? "h-16 w-16 rounded-full"
                  : "h-16 w-16 rounded-xl"
              )}
            >
              <Image
                src={trimmedValue}
                alt={`Pré-visualização: ${label}`}
                width={64}
                height={64}
                unoptimized
                className={cn(
                  "h-full w-full",
                  resolvedVariant === "avatar" ? "object-cover" : "object-contain p-1"
                )}
              />
            </a>
          )
        ) : (
          <div
            aria-hidden="true"
            className={cn(
              "flex h-14 w-14 shrink-0 items-center justify-center border border-dashed border-line bg-surface-muted/60 text-ink-muted",
              resolvedVariant === "avatar" ? "rounded-full" : "rounded-xl"
            )}
          >
            {meta.defaultIsPdfOnly ? (
              <FileText className="h-5 w-5" />
            ) : (
              <ImageIcon className="h-5 w-5" />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={triggerPicker}
              disabled={disabled || uploading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-civic-900 bg-civic-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-civic-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Enviando...</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{hasValue ? "Substituir arquivo" : "Selecionar arquivo"}</span>
                </>
              )}
            </button>

            {hasValue && (
              <button
                type="button"
                onClick={handleRemove}
                disabled={disabled || uploading}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remover</span>
              </button>
            )}
          </div>

          <p className="text-[11px] text-ink-muted">
            Formatos: <strong>{meta.formatsLabel}</strong> • Máximo: <strong>{resolvedMaxMb} MB</strong>
          </p>
        </div>
      </div>

      {hint && !errorMessage && (
        <p id={hintId} className="text-xs leading-relaxed text-ink-muted">
          {hint}
        </p>
      )}

      {statusMessage && !errorMessage && (
        <p
          id={statusId}
          aria-live="polite"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </p>
      )}

      {errorMessage && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-700">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

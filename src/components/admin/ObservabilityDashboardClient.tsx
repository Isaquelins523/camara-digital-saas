"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Globe,
  HardDrive,
  History,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { formatDateTimeBR } from "@/lib/format";

export interface ObservabilityResponse {
  runtime: {
    uptimeSeconds: number;
    nodeVersion: string;
    memoryRssMb: number;
    memoryHeapUsedMb: number;
    memoryHeapTotalMb: number;
  };
  database: {
    status: "connected" | "error";
    latencyMs: number;
    sizeMb: number;
    activeConnections: number;
    chambersTotal: number;
    chambersActive: number;
    usersActive: number;
    sessionsActive: number;
  };
  uploads: {
    totalFiles: number;
    totalSizeMb: number;
  };
  lastBackup: {
    status: "OK" | "ERROR";
    finishedAt: string;
    dumpFile: string | null;
    uploadsFile: string | null;
    dumpSizeMb: number | null;
    uploadsSizeMb: number | null;
    sha256: string | null;
    message: string | null;
  } | null;
  errors: Array<{
    id: string;
    source: "SERVER" | "CLIENT";
    requestId: string | null;
    chamberId: string | null;
    chamber: { id: string; name: string; slug: string } | null;
    userId: string | null;
    user: { id: string; name: string; email: string } | null;
    route: string | null;
    statusCode: number | null;
    errorName: string | null;
    message: string;
    stack: string | null;
    digest: string | null;
    userAgent: string | null;
    resolved: boolean;
    resolvedAt: string | null;
    resolvedByUserId: string | null;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    chamberId: string;
    chamber: { id: string; name: string; slug: string };
    userId: string | null;
    user: { id: string; name: string; email: string } | null;
    userRole: string | null;
    action: string;
    entityType: string;
    entityId: string;
    ipAddress: string | null;
    createdAt: string;
  }>;
  chambers: Array<{ id: string; name: string; slug: string }>;
}

const UPTIME_HEALTH_URL = `${(
  process.env.NEXT_PUBLIC_APP_URL || "https://camara.fibran1.tech"
).replace(/\/+$/, "")}/api/health`;

const BACKUP_MAX_AGE_MS = 36 * 60 * 60 * 1000;

function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${secs}s`;
  }
  return `${secs}s`;
}

function formatNumberBR(value: number | null | undefined, decimals = 1): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

function summarizeStack(stack: string, maxLines = 4, maxChars = 360): string {
  const lines = stack
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .slice(0, maxLines);
  const joined = lines.join("\n");
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars)}…`;
}

function getBackupStatusInfo(lastBackup: ObservabilityResponse["lastBackup"]): {
  variant: "green" | "yellow" | "red";
  label: string;
  helper: string;
} {
  if (!lastBackup) {
    return {
      variant: "yellow",
      label: "Atenção",
      helper: "Nenhum registro de backup encontrado em .system/last-backup.json.",
    };
  }

  if (lastBackup.status === "ERROR") {
    return {
      variant: "red",
      label: "Falha",
      helper: lastBackup.message || "A última execução do backup reportou erro.",
    };
  }

  const finishedMs = new Date(lastBackup.finishedAt).getTime();
  if (Number.isNaN(finishedMs) || Date.now() - finishedMs >= BACKUP_MAX_AGE_MS) {
    return {
      variant: "yellow",
      label: "Atenção",
      helper: "Último backup com mais de 36 horas ou data inválida.",
    };
  }

  return {
    variant: "green",
    label: "Em Dia",
    helper: lastBackup.message || "Backup diário verificado nas últimas 36 horas.",
  };
}

export function ObservabilityDashboardClient() {
  const [data, setData] = useState<ObservabilityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<"errors" | "audit">("errors");

  // Filtros Caixa de Erros
  const [resolvedFilter, setResolvedFilter] = useState<"" | "false" | "true">("");
  const [sourceFilter, setSourceFilter] = useState<"" | "SERVER" | "CLIENT">("");

  // Filtros Trilha de Auditoria
  const [chamberFilter, setChamberFilter] = useState<string>("");
  const [actionInput, setActionInput] = useState<string>("");
  const [debouncedAction, setDebouncedAction] = useState<string>("");

  // Estados de interação
  const [updatingErrorId, setUpdatingErrorId] = useState<string | null>(null);
  const [expandedStacks, setExpandedStacks] = useState<Record<string, boolean>>({});
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "warning" | "info";
    title: string;
    message: string;
  } | null>(null);

  const fetchSeqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedAction(actionInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [actionInput]);

  const fetchObservability = useCallback(
    async (isManual = false) => {
      const requestSeq = ++fetchSeqRef.current;
      setRefreshing(true);

      const params = new URLSearchParams();
      if (resolvedFilter) params.set("resolved", resolvedFilter);
      if (sourceFilter) params.set("source", sourceFilter);
      if (chamberFilter) params.set("chamberId", chamberFilter);
      if (debouncedAction) params.set("action", debouncedAction);

      const queryString = params.toString();
      const url = queryString
        ? `/api/admin/observability?${queryString}`
        : "/api/admin/observability";

      try {
        const response = await fetch(url, { cache: "no-store" });
        const payload = (await response.json().catch(() => null)) as
          | (ObservabilityResponse & { error?: string })
          | null;

        if (requestSeq !== fetchSeqRef.current) return;

        if (!response.ok || !payload || !payload.database || !payload.runtime) {
          setFeedback({
            variant: "danger",
            title: "Erro ao carregar observabilidade",
            message:
              payload?.error ||
              "Não foi possível obter as métricas de saúde da plataforma.",
          });
          return;
        }

        setData(payload);
        if (isManual) {
          setFeedback(null);
        }
      } catch {
        if (requestSeq !== fetchSeqRef.current) return;
        setFeedback({
          variant: "danger",
          title: "Falha de comunicação",
          message:
            "Erro de rede ao consultar o endpoint /api/admin/observability.",
        });
      } finally {
        if (requestSeq === fetchSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [resolvedFilter, sourceFilter, chamberFilter, debouncedAction]
  );

  useEffect(() => {
    void fetchObservability(false);
  }, [fetchObservability]);

  async function handleCopyHealthUrl() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(UPTIME_HEALTH_URL);
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2500);
        return;
      }
      throw new Error("Clipboard unavailable");
    } catch {
      setFeedback({
        variant: "warning",
        title: "Não foi possível copiar automaticamente",
        message: "Selecione a URL exibida e pressione Ctrl+C para copiar.",
      });
    }
  }

  async function handleToggleErrorResolved(errorId: string, nextResolved: boolean) {
    setUpdatingErrorId(errorId);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/observability/errors/${errorId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolved: nextResolved }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        errorEvent?: {
          id: string;
          resolved: boolean;
          resolvedAt: string | null;
          resolvedByUserId: string | null;
        };
      } | null;

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Não foi possível atualizar o incidente",
          message:
            payload?.error ||
            "Falha ao alterar o estado de resolução do evento de erro.",
        });
        return;
      }

      setFeedback({
        variant: nextResolved ? "success" : "info",
        title: nextResolved ? "Incidente marcado como resolvido" : "Incidente reaberto",
        message: nextResolved
          ? "O evento foi encerrado e registrado na trilha de auditoria imutável."
          : "O evento voltou para a fila de incidentes em aberto.",
      });

      await fetchObservability(false);
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao tentar atualizar o status do incidente.",
      });
    } finally {
      setUpdatingErrorId(null);
    }
  }

  const backupInfo = useMemo(
    () => (data ? getBackupStatusInfo(data.lastBackup) : null),
    [data]
  );

  const openErrorsCount = useMemo(
    () => (data ? data.errors.filter((item) => !item.resolved).length : 0),
    [data]
  );

  return (
    <div className="min-w-0 space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy" dot>
              Super Administrador SaaS
            </Badge>
            <Badge variant="diamond">Observabilidade Enxuta</Badge>
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
            Observabilidade &amp; Saúde da Plataforma
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Monitoramento em tempo real do PostgreSQL, servidor Node.js, armazenamento
            de uploads, último backup da VPS, incidentes e auditoria global.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => void fetchObservability(true)}
          disabled={refreshing}
          className="shrink-0"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          {refreshing ? "Atualizando..." : "Atualizar Agora"}
        </Button>
      </div>

      {/* Feedback */}
      {feedback && (
        <AlertBanner variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* Estado inicial de carregamento */}
      {loading && !data ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          aria-busy="true"
          aria-label="Carregando métricas de observabilidade"
        >
          {[1, 2, 3, 4].map((idx) => (
            <Card key={idx}>
              <CardContent className="space-y-3">
                <div className="h-4 w-32 animate-pulse rounded bg-surface-muted" />
                <div className="h-8 w-24 animate-pulse rounded bg-surface-muted" />
                <div className="h-3 w-full animate-pulse rounded bg-surface-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : data ? (
        <>
          {/* 4 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* KPI 1: Banco PostgreSQL */}
            <Card className="min-w-0 hover:shadow-elevated">
              <CardContent className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Banco PostgreSQL
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Badge
                        variant={data.database.status === "connected" ? "green" : "red"}
                        dot
                      >
                        {data.database.status === "connected" ? "Conectado" : "Erro"}
                      </Badge>
                      <span className="text-lg font-extrabold text-civic-950 tabular-nums">
                        {data.database.latencyMs} ms
                      </span>
                    </div>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/80">
                    <Database className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-line/70 pt-3 text-xs">
                  <div>
                    <dt className="text-ink-muted">Tamanho</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {formatNumberBR(data.database.sizeMb)} MB
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Conexões</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {data.database.activeConnections} ativas
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Câmaras</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {data.database.chambersActive} / {data.database.chambersTotal}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Usuários / Sessões</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {data.database.usersActive} / {data.database.sessionsActive}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            {/* KPI 2: Servidor Node.js */}
            <Card className="min-w-0 hover:shadow-elevated">
              <CardContent className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Servidor Node.js
                    </p>
                    <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                      {formatUptime(data.runtime.uptimeSeconds)}
                    </p>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
                    <Server className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-line/70 pt-3 text-xs">
                  <div>
                    <dt className="text-ink-muted">Versão Node</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {data.runtime.nodeVersion}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">RAM RSS</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {formatNumberBR(data.runtime.memoryRssMb)} MB
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-ink-muted">Heap Usado / Total</dt>
                    <dd className="font-bold text-ink tabular-nums">
                      {formatNumberBR(data.runtime.memoryHeapUsedMb)} /{" "}
                      {formatNumberBR(data.runtime.memoryHeapTotalMb)} MB
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            {/* KPI 3: Uploads Locais */}
            <Card className="min-w-0 hover:shadow-elevated">
              <CardContent className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Uploads Locais
                    </p>
                    <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                      {data.uploads.totalFiles} arquivos
                    </p>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/80">
                    <HardDrive className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <div className="border-t border-line/70 pt-3 text-xs">
                  <p className="text-ink-muted">Espaço ocupado no volume</p>
                  <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                    {formatNumberBR(data.uploads.totalSizeMb)} MB
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    PDFs, atas, pareceres, fotos e comprovantes.
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* KPI 4: Último Backup VPS */}
            <Card className="min-w-0 hover:shadow-elevated">
              <CardContent className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Último Backup VPS
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {backupInfo && (
                        <Badge variant={backupInfo.variant} dot>
                          {backupInfo.label}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>

                {data.lastBackup ? (
                  <dl className="space-y-1.5 border-t border-line/70 pt-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">Execução</dt>
                      <dd className="font-bold text-ink tabular-nums">
                        {formatDateTimeBR(data.lastBackup.finishedAt)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">Dump / Uploads</dt>
                      <dd className="font-bold text-ink tabular-nums">
                        {formatNumberBR(data.lastBackup.dumpSizeMb)} /{" "}
                        {formatNumberBR(data.lastBackup.uploadsSizeMb)} MB
                      </dd>
                    </div>
                    {data.lastBackup.sha256 && (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-ink-muted">SHA-256</dt>
                        <dd
                          className="font-mono text-[11px] font-semibold text-ink"
                          title={data.lastBackup.sha256}
                        >
                          {data.lastBackup.sha256.slice(0, 12)}…
                        </dd>
                      </div>
                    )}
                    {data.lastBackup.message && (
                      <p className="break-words pt-0.5 text-[11px] text-ink-muted">
                        {data.lastBackup.message}
                      </p>
                    )}
                  </dl>
                ) : (
                  <div className="border-t border-line/70 pt-3 text-xs text-ink-muted">
                    <p className="break-words">{backupInfo?.helper}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Bloco Monitoramento Externo (UptimeRobot) */}
          <Card className="border-civic-200">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
                    <Globe className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="text-base">
                      Monitoramento Externo (UptimeRobot)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Cadastre este endpoint HTTPS no UptimeRobot (intervalo de 5
                      minutos, verificação por palavra-chave{" "}
                      <code className="font-mono text-ink">&quot;status&quot;:&quot;ok&quot;</code>
                      ).
                    </CardDescription>
                  </div>
                </div>

                <Button
                  variant={copiedUrl ? "success" : "outline"}
                  size="sm"
                  onClick={() => void handleCopyHealthUrl()}
                  className="min-h-[44px] shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      URL Copiada
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copiar URL
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              <div className="rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5">
                <code className="block break-all font-mono text-xs font-semibold text-civic-950 sm:text-sm">
                  {UPTIME_HEALTH_URL}
                </code>
              </div>
            </CardContent>
          </Card>

          {/* Navegação por Abas */}
          <div className="min-w-0 space-y-4">
            <div
              role="tablist"
              aria-label="Registros de observabilidade e auditoria"
              className="flex flex-wrap gap-2 border-b border-line pb-3"
            >
              <button
                id="tab-errors"
                type="button"
                role="tab"
                aria-selected={activeTab === "errors"}
                aria-controls="panel-errors"
                onClick={() => setActiveTab("errors")}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                  activeTab === "errors"
                    ? "bg-civic-900 text-white shadow-sm"
                    : "border border-line bg-surface-elevated text-ink hover:bg-surface-muted"
                }`}
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Caixa de Erros &amp; Incidentes
                <Badge
                  variant={openErrorsCount > 0 ? "red" : "green"}
                  className="ml-1"
                >
                  {data.errors.length}
                </Badge>
              </button>

              <button
                id="tab-audit"
                type="button"
                role="tab"
                aria-selected={activeTab === "audit"}
                aria-controls="panel-audit"
                onClick={() => setActiveTab("audit")}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                  activeTab === "audit"
                    ? "bg-civic-900 text-white shadow-sm"
                    : "border border-line bg-surface-elevated text-ink hover:bg-surface-muted"
                }`}
              >
                <History className="h-4 w-4" aria-hidden="true" />
                Trilha de Auditoria (AuditLog)
                <Badge variant="slate" className="ml-1">
                  {data.auditLogs.length}
                </Badge>
              </button>
            </div>

            {/* Painel 1: Caixa de Erros & Incidentes */}
            {activeTab === "errors" && (
              <section
                id="panel-errors"
                role="tabpanel"
                aria-labelledby="tab-errors"
                className="min-w-0 space-y-4"
              >
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <CardTitle>Caixa de Erros &amp; Incidentes</CardTitle>
                        <CardDescription>
                          Últimos 50 eventos registrados no servidor ou reportados
                          pelos navegadores com dados sensíveis sanitizados (LGPD).
                        </CardDescription>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="filter-error-status"
                          className="block text-xs font-bold uppercase tracking-wider text-ink-muted"
                        >
                          Status do Incidente
                        </label>
                        <select
                          id="filter-error-status"
                          value={resolvedFilter}
                          onChange={(e) =>
                            setResolvedFilter(
                              e.target.value as "" | "false" | "true"
                            )
                          }
                          className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-sm text-ink shadow-sm focus:border-civic-600 focus:ring-4 focus:ring-civic-600/15"
                        >
                          <option value="">Todos</option>
                          <option value="false">Abertos</option>
                          <option value="true">Resolvidos</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="filter-error-source"
                          className="block text-xs font-bold uppercase tracking-wider text-ink-muted"
                        >
                          Origem
                        </label>
                        <select
                          id="filter-error-source"
                          value={sourceFilter}
                          onChange={(e) =>
                            setSourceFilter(
                              e.target.value as "" | "SERVER" | "CLIENT"
                            )
                          }
                          className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-sm text-ink shadow-sm focus:border-civic-600 focus:ring-4 focus:ring-civic-600/15"
                        >
                          <option value="">Todas</option>
                          <option value="SERVER">Servidor</option>
                          <option value="CLIENT">Navegador</option>
                        </select>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {data.errors.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-line bg-surface-muted/40 px-6 py-10 text-center">
                        <CheckCircle2
                          className="mx-auto h-8 w-8 text-emerald-700"
                          aria-hidden="true"
                        />
                        <p className="mt-2 text-sm font-bold text-ink">
                          Nenhum erro encontrado para os filtros aplicados
                        </p>
                        <p className="mt-1 text-xs text-ink-muted">
                          Não há incidentes registrados nesta combinação de status e
                          origem.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {data.errors.map((err) => {
                          const isExpanded = Boolean(expandedStacks[err.id]);
                          const isBusy = updatingErrorId === err.id;
                          return (
                            <article
                              key={err.id}
                              className="min-w-0 rounded-2xl border border-line bg-surface-muted/30 p-4 transition-colors hover:bg-surface-muted/50"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                  <Badge
                                    variant={err.source === "SERVER" ? "navy" : "diamond"}
                                  >
                                    {err.source === "SERVER" ? "Servidor" : "Navegador"}
                                  </Badge>
                                  <Badge
                                    variant={err.resolved ? "green" : "red"}
                                    dot
                                  >
                                    {err.resolved ? "Resolvido" : "Aberto"}
                                  </Badge>
                                  {err.statusCode !== null && (
                                    <Badge variant="slate" className="font-mono">
                                      HTTP {err.statusCode}
                                    </Badge>
                                  )}
                                  {err.digest && (
                                    <Badge variant="yellow" className="font-mono">
                                      Digest: {err.digest}
                                    </Badge>
                                  )}
                                  {err.chamber && (
                                    <Badge variant="slate">{err.chamber.name}</Badge>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                    {formatDateTimeBR(err.createdAt)}
                                  </span>
                                  <Button
                                    variant={err.resolved ? "outline" : "success"}
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleToggleErrorResolved(
                                        err.id,
                                        !err.resolved
                                      )
                                    }
                                    className="min-h-[44px]"
                                  >
                                    {err.resolved ? (
                                      <>
                                        <RotateCcw
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                        {isBusy ? "Salvando..." : "Reabrir"}
                                      </>
                                    ) : (
                                      <>
                                        <CheckCircle2
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                        {isBusy ? "Salvando..." : "Marcar Resolvido"}
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </div>

                              <div className="mt-3 space-y-2">
                                <p className="break-words text-sm font-bold text-ink">
                                  {err.errorName ? `${err.errorName}: ` : ""}
                                  {err.message}
                                </p>

                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                                  <span className="min-w-0 break-all">
                                    <strong className="text-ink">Rota:</strong>{" "}
                                    <code className="font-mono">
                                      {err.route || "—"}
                                    </code>
                                  </span>
                                  <span className="min-w-0 break-all">
                                    <strong className="text-ink">Request ID:</strong>{" "}
                                    <code className="font-mono">
                                      {err.requestId || "—"}
                                    </code>
                                  </span>
                                  {err.user && (
                                    <span className="min-w-0 break-words">
                                      <strong className="text-ink">Usuário:</strong>{" "}
                                      {err.user.name}
                                    </span>
                                  )}
                                  {err.resolved && err.resolvedAt && (
                                    <span className="tabular-nums">
                                      <strong className="text-ink">Resolvido em:</strong>{" "}
                                      {formatDateTimeBR(err.resolvedAt)}
                                    </span>
                                  )}
                                </div>

                                {err.stack && (
                                  <div className="min-w-0 space-y-1.5 pt-1">
                                    <pre className="max-h-52 max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-elevated p-3 font-mono text-[11px] leading-relaxed text-ink">
                                      {isExpanded
                                        ? err.stack
                                        : summarizeStack(err.stack)}
                                    </pre>
                                    {err.stack.length > 360 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedStacks((prev) => ({
                                            ...prev,
                                            [err.id]: !isExpanded,
                                          }))
                                        }
                                        className="min-h-[36px] text-xs font-semibold text-civic-800 underline-offset-2 hover:underline"
                                      >
                                        {isExpanded
                                          ? "Recolher pilha de erro"
                                          : "Ver pilha completa"}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </section>
            )}

            {/* Painel 2: Trilha de Auditoria (AuditLog) */}
            {activeTab === "audit" && (
              <section
                id="panel-audit"
                role="tabpanel"
                aria-labelledby="tab-audit"
                className="min-w-0 space-y-4"
              >
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Activity className="h-5 w-5 text-civic-800" aria-hidden="true" />
                      Trilha de Auditoria Global (AuditLog)
                    </CardTitle>
                    <CardDescription>
                      Últimos 50 eventos imutáveis registrados em todas as Câmaras da
                      plataforma.
                    </CardDescription>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="filter-audit-chamber"
                          className="block text-sm font-semibold text-ink"
                        >
                          Câmara Municipal
                        </label>
                        <select
                          id="filter-audit-chamber"
                          value={chamberFilter}
                          onChange={(e) => setChamberFilter(e.target.value)}
                          className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm text-ink shadow-sm focus:border-civic-600 focus:ring-4 focus:ring-civic-600/15"
                        >
                          <option value="">Todas as Câmaras</option>
                          {data.chambers.map((chamber) => (
                            <option key={chamber.id} value={chamber.id}>
                              {chamber.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <Input
                        label="Filtrar por Ação"
                        placeholder="Ex.: SYSTEM_ERROR_RESOLVED, LOGIN..."
                        value={actionInput}
                        onChange={(e) => setActionInput(e.target.value)}
                      />
                    </div>
                  </CardHeader>

                  <CardContent className="min-w-0">
                    {data.auditLogs.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-line bg-surface-muted/40 px-6 py-10 text-center">
                        <p className="text-sm font-bold text-ink">
                          Nenhum evento de auditoria encontrado
                        </p>
                        <p className="mt-1 text-xs text-ink-muted">
                          Ajuste os filtros de Câmara ou ação para ampliar a busca.
                        </p>
                      </div>
                    ) : (
                      <DataTable caption="Registros recentes da trilha de auditoria imutável">
                        <TableHead>
                          <TableRow>
                            <TableHeaderCell>Data / Hora</TableHeaderCell>
                            <TableHeaderCell>Ação</TableHeaderCell>
                            <TableHeaderCell>Câmara</TableHeaderCell>
                            <TableHeaderCell>Usuário</TableHeaderCell>
                            <TableHeaderCell>Entidade</TableHeaderCell>
                            <TableHeaderCell>IP</TableHeaderCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {data.auditLogs.map((log) => (
                            <TableRow key={log.id}>
                              <TableCell className="whitespace-nowrap text-xs text-ink-muted">
                                {formatDateTimeBR(log.createdAt)}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="navy"
                                  className="font-mono text-[11px]"
                                >
                                  {log.action}
                                </Badge>
                              </TableCell>
                              <TableCell className="min-w-[160px] text-xs font-semibold text-ink">
                                {log.chamber.name}
                              </TableCell>
                              <TableCell className="text-xs">
                                {log.user ? (
                                  <div>
                                    <p className="font-semibold text-ink">
                                      {log.user.name}
                                    </p>
                                    <p className="text-[11px] text-ink-muted">
                                      {log.userRole || log.user.email}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="text-ink-muted">
                                    {log.userRole || "Sistema"}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                <span className="font-semibold text-ink">
                                  {log.entityType}
                                </span>{" "}
                                <span className="text-ink-muted" title={log.entityId}>
                                  ({log.entityId.slice(0, 12)}…)
                                </span>
                              </TableCell>
                              <TableCell className="whitespace-nowrap font-mono text-xs text-ink-muted">
                                {log.ipAddress || "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </DataTable>
                    )}
                  </CardContent>
                </Card>
              </section>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

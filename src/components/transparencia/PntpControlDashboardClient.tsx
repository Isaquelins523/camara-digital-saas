"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { AlertBanner } from "@/components/ui/AlertBanner";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { formatDateBR, formatDateTimeBR } from "@/lib/format";
import { labelEsicStatus, labelPtBr } from "@/lib/labels";
import type { PntpScorecard } from "@/lib/pntp/score";

interface AlertItem {
  id: string;
  sourceType: string;
  sourceId: string;
  severity: "GREEN" | "YELLOW" | "ORANGE" | "RED";
  title: string;
  message: string;
  recipientRole: string;
  escalatedToInternalControl: boolean;
  createdAt: string;
}

interface EsicItem {
  id: string;
  protocolNumber: string;
  requesterName: string;
  requesterCpfMasked: string;
  subject: string;
  description: string;
  status: string;
  dueDate: string;
  responseText: string | null;
}

interface OuvidoriaItem {
  id: string;
  protocolNumber: string;
  type: string;
  isAnonymous: boolean;
  citizenName: string | null;
  subject: string;
  description: string;
  status: string;
  responseText: string | null;
}

const SEVERITY_BADGE = {
  GREEN: "green",
  YELLOW: "yellow",
  ORANGE: "orange",
  RED: "red",
} as const;

export function PntpControlDashboardClient({
  initialScorecard,
  openAlerts,
  esicRequests,
  ombudsmanManifestations,
  canManageTransparency,
  canDeclareNonOccurrence,
}: {
  initialScorecard: PntpScorecard;
  openAlerts: AlertItem[];
  esicRequests: EsicItem[];
  ombudsmanManifestations: OuvidoriaItem[];
  canManageTransparency: boolean;
  canDeclareNonOccurrence: boolean;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{
    type: "success" | "danger" | "info";
    title: string;
    message: string;
  } | null>(null);

  const [scanning, setScanning] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Non-occurrence form
  const nonOccCandidates = initialScorecard.criteria.filter(
    (c) => c.level !== "ESSENTIAL" && (c.allowsNonOccurrence || c.code === "8.6")
  );
  const [nonOccCode, setNonOccCode] = useState(nonOccCandidates[0]?.code ?? "20.10");
  const [nonOccPeriod, setNonOccPeriod] = useState("2026-04");
  const [nonOccYear, setNonOccYear] = useState(2026);
  const [nonOccJustification, setNonOccJustification] = useState(
    "Declaramos formalmente que não houve ocorrência/movimentação para este item no período informado."
  );
  const [declaring, setDeclaring] = useState(false);

  // CSV / XLSX Importer
  const [importDataset, setImportDataset] = useState<"despesas" | "duodecimos" | "pessoal">(
    "despesas"
  );
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  // e-SIC / Ouvidoria response
  const [esicDrafts, setEsicDrafts] = useState<Record<string, string>>({});
  const [ouvDrafts, setOuvDrafts] = useState<Record<string, string>>({});
  const [respondingId, setRespondingId] = useState<string | null>(null);

  async function handleScanAlerts() {
    setScanning(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/pntp/alerts/scan", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "danger", title: "Falha na varredura", message: data.error });
        return;
      }
      setFeedback({
        type: "success",
        title: "Varredura PNTP concluída",
        message: `${data.criteriaUpdated} critério(s) recalculado(s), ${data.alertsCreated} novo(s) alerta(s), ${data.alertsResolved} resolvido(s).`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "danger", title: "Erro", message: "Erro ao executar varredura." });
    } finally {
      setScanning(false);
    }
  }

  async function handleResolveAlert(alertId: string) {
    setResolvingId(alertId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/pntp/alerts/${alertId}/resolve`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "danger", title: "Erro", message: data.error });
        return;
      }
      setFeedback({
        type: "success",
        title: "Alerta resolvido",
        message: "O alerta foi encerrado e registrado na trilha de auditoria.",
      });
      router.refresh();
    } catch {
      setFeedback({ type: "danger", title: "Erro", message: "Falha ao resolver alerta." });
    } finally {
      setResolvingId(null);
    }
  }

  async function handleDeclareNonOccurrence(e: React.FormEvent) {
    e.preventDefault();
    setDeclaring(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/pntp/non-occurrence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criterionCode: nonOccCode,
          referencePeriod: nonOccPeriod,
          year: nonOccYear,
          justification: nonOccJustification,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "danger",
          title: "Declaração bloqueada pelo Motor PNTP",
          message: data.error ?? "Não permitido para este critério.",
        });
        return;
      }
      setFeedback({
        type: "success",
        title: "Declaração de Não Ocorrência publicada",
        message: `Critério ${nonOccCode} (${nonOccPeriod}) atualizado com hash SHA-256 auditado.`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "danger", title: "Erro", message: "Falha ao publicar declaração." });
    } finally {
      setDeclaring(false);
    }
  }

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!importFile) {
      setFeedback({
        type: "danger",
        title: "Arquivo obrigatório",
        message: "Selecione uma planilha CSV ou XLSX.",
      });
      return;
    }

    setImporting(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("dataset", importDataset);
      fd.append("file", importFile);

      const res = await fetch("/api/pntp/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "danger",
          title: "Importação rejeitada",
          message: data.error ?? "Verifique os campos obrigatórios.",
        });
        return;
      }
      setFeedback({
        type: "success",
        title: "Planilha importada com sucesso",
        message: `${data.importedCount} registro(s) em "${data.dataset}" gravados. Critérios atualizados: ${data.criteriaUpdated.join(", ")}.`,
      });
      setImportFile(null);
      router.refresh();
    } catch {
      setFeedback({ type: "danger", title: "Erro", message: "Falha no envio da planilha." });
    } finally {
      setImporting(false);
    }
  }

  async function handleRespondEsic(id: string) {
    const responseText = esicDrafts[id]?.trim();
    if (!responseText) return;
    setRespondingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/pntp/esic/${id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ANSWERED", responseText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "danger", title: "Erro e-SIC", message: data.error });
        return;
      }
      setFeedback({
        type: "success",
        title: "Pedido e-SIC respondido",
        message: `Protocolo ${data.request.protocolNumber} atualizado e critério 12.1 renovado.`,
      });
      router.refresh();
    } finally {
      setRespondingId(null);
    }
  }

  async function handleRespondOuvidoria(id: string) {
    const responseText = ouvDrafts[id]?.trim();
    if (!responseText) return;
    setRespondingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/pntp/ouvidoria/${id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "RESPONDED", responseText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "danger", title: "Erro Ouvidoria", message: data.error });
        return;
      }
      setFeedback({
        type: "success",
        title: "Manifestação respondida",
        message: `Protocolo ${data.manifestation.protocolNumber} atualizado e critério 14.1 renovado.`,
      });
      router.refresh();
    } finally {
      setRespondingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {feedback && (
        <AlertBanner variant={feedback.type} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* Scorecard Selo Diamante + Semáforo */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="hover:shadow-elevated lg:col-span-2">
          <CardContent className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Autoavaliação PNTP 2026
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                {initialScorecard.overallScorePercent.toFixed(1)}%
              </p>
              <div className="mt-2.5">
                <Badge variant={initialScorecard.isDiamondEligible ? "diamond" : "orange"} dot>
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  {initialScorecard.sealLabel}
                </Badge>
              </div>
            </div>
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
              <Award className="h-8 w-8" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                7 Essenciais
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-emerald-800 tabular-nums">
                {initialScorecard.essentialsCompliant}/{initialScorecard.essentialsTotal}
              </p>
              <p className="mt-1 text-xs text-ink-muted">100% obrigatórios para selo</p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent>
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Semáforo (V / A / L / Vm)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs font-bold tabular-nums">
              <Badge variant="green" dot>{initialScorecard.trafficLightCounts.GREEN} Verde</Badge>
              <Badge variant="yellow" dot>{initialScorecard.trafficLightCounts.YELLOW} Amarelo</Badge>
              <Badge variant="orange" dot>{initialScorecard.trafficLightCounts.ORANGE} Laranja</Badge>
              <Badge variant="red" dot>{initialScorecard.trafficLightCounts.RED} Vermelho</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex flex-col justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted tabular-nums">
              Alertas Abertos ({openAlerts.length})
            </p>
            <Button onClick={handleScanAlerts} disabled={scanning} variant="primary" size="md" className="w-full">
              <RefreshCw className={`h-4 w-4 ${scanning ? "animate-spin" : ""}`} aria-hidden="true" />
              {scanning ? "Varrendo..." : "Varrer Prazos PNTP"}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Motor de Alertas Unificado */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-amber-700" aria-hidden="true" />
            Semáforo de Prazos &amp; Escalonamento ao Controle Interno
          </CardTitle>
          <CardDescription>
            Alertas gerados automaticamente para critérios PNTP, prazos de comissões e sanção/veto.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {openAlerts.length === 0 ? (
            <AlertBanner variant="success" title="Nenhum alerta pendente">
              Todos os prazos monitorados encontram-se em conformidade.
            </AlertBanner>
          ) : (
            openAlerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line bg-surface-muted/40 p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={SEVERITY_BADGE[a.severity]}>{labelPtBr(a.severity)}</Badge>
                    <Badge variant="slate">{labelPtBr(a.sourceType)}</Badge>
                    {a.escalatedToInternalControl && (
                      <Badge variant="red">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Escalonado ao Controle Interno
                      </Badge>
                    )}
                  </div>
                  <p className="font-bold text-ink">{a.title}</p>
                  <p className="text-xs text-ink-muted">{a.message}</p>
                  <p className="text-[11px] text-ink-muted">
                    Destinatário: {labelPtBr(a.recipientRole)} • Gerado em {formatDateTimeBR(a.createdAt)}
                  </p>
                </div>

                {canManageTransparency && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={resolvingId === a.id}
                    onClick={() => handleResolveAlert(a.id)}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {resolvingId === a.id ? "Resolvendo..." : "Marcar Resolvido"}
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Declaração de Não Ocorrência (1 Clique) + Importador CSV/XLSX */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileCheck2 className="h-5 w-5 text-sky-800" aria-hidden="true" />
              Botão 1 Clique — Declaração de Não Ocorrência
            </CardTitle>
            <CardDescription>
              Bloqueia automaticamente os 7 Essenciais e o PCA (8.6) quando há licitações/contratos.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleDeclareNonOccurrence} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="nonocc-code" className="mb-1 block text-xs font-bold text-ink">
                    Critério PNTP
                  </label>
                  <select
                    id="nonocc-code"
                    value={nonOccCode}
                    onChange={(e) => setNonOccCode(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm"
                  >
                    {nonOccCandidates.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.title.slice(0, 52)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="nonocc-period" className="mb-1 block text-xs font-bold text-ink">
                    Período
                  </label>
                  <input
                    id="nonocc-period"
                    type="text"
                    value={nonOccPeriod}
                    onChange={(e) => {
                      setNonOccPeriod(e.target.value);
                      const y = Number(e.target.value.slice(0, 4));
                      if (Number.isInteger(y) && y >= 2020) setNonOccYear(y);
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="nonocc-just" className="mb-1 block text-xs font-bold text-ink">
                  Justificativa Formal
                </label>
                <textarea
                  id="nonocc-just"
                  rows={3}
                  value={nonOccJustification}
                  onChange={(e) => setNonOccJustification(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white p-2.5 text-sm"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={declaring || !canDeclareNonOccurrence}
              >
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                {declaring ? "Publicando..." : "Confirmar Não Ocorrência no Período"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Importador CSV / XLSX para Transparência
            </CardTitle>
            <CardDescription>
              Atualiza Despesas (exige <code>processNumber</code>/<code>procurementId</code> — 4.3),
              Duodécimos (3.1) ou Folha (6.1 com máscara LGPD).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleImportSubmit} className="space-y-3">
              <div>
                <label htmlFor="import-dataset" className="mb-1 block text-xs font-bold text-ink">
                  Conjunto de Dados
                </label>
                <select
                  id="import-dataset"
                  value={importDataset}
                  onChange={(e) =>
                    setImportDataset(e.target.value as "despesas" | "duodecimos" | "pessoal")
                  }
                  className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="despesas">Despesas (4.1–4.3 + Ordem Cronológica 9.4)</option>
                  <option value="duodecimos">Receitas / Duodécimos (3.1)</option>
                  <option value="pessoal">Folha de Pagamento / Pessoal (6.1)</option>
                </select>
              </div>

              <div>
                <label htmlFor="import-file" className="mb-1 block text-xs font-bold text-ink">
                  Planilha (.csv ou .xlsx)
                </label>
                <input
                  id="import-file"
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                  className="block w-full rounded-lg border border-line bg-white p-2 text-sm"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                disabled={importing || !canManageTransparency}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {importing ? "Importando..." : "Importar e Atualizar PNTP"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Atendimento e-SIC (12.1) e Ouvidoria (14.1) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-5 w-5 text-civic-800" aria-hidden="true" />
              e-SIC (12.1) — Pedidos de Informação
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {esicRequests.map((req) => (
              <div key={req.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-civic-950">{req.protocolNumber}</span>
                  <Badge variant={req.status === "ANSWERED" ? "green" : "yellow"}>
                    {labelEsicStatus(req.status)}
                  </Badge>
                </div>
                <p className="mt-1 font-semibold">{req.subject}</p>
                <p className="text-xs text-ink-muted">
                  {req.requesterName} ({req.requesterCpfMasked}) • Prazo: {formatDateBR(req.dueDate)}
                </p>
                {req.responseText && (
                  <p className="mt-2 rounded bg-emerald-50 p-2 text-xs text-emerald-950">
                    Resposta: {req.responseText}
                  </p>
                )}
                {canManageTransparency && req.status !== "ANSWERED" && req.status !== "CLOSED" && (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      placeholder="Digite a resposta oficial..."
                      value={esicDrafts[req.id] ?? ""}
                      onChange={(e) =>
                        setEsicDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="min-h-[38px] flex-1 rounded border border-line px-2.5 text-xs"
                    />
                    <Button
                      size="sm"
                      disabled={respondingId === req.id}
                      onClick={() => handleRespondEsic(req.id)}
                    >
                      Responder
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Ouvidoria (14.1) — Manifestações
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {ombudsmanManifestations.map((m) => (
              <div key={m.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-legislative-800">
                    {m.protocolNumber}
                  </span>
                  <Badge variant={m.status === "RESPONDED" ? "green" : "yellow"}>
                    {labelPtBr(m.status)}
                  </Badge>
                </div>
                <p className="mt-1 font-semibold">
                  [{labelPtBr(m.type)}] {m.subject}
                </p>
                <p className="text-xs text-ink-muted">
                  {m.isAnonymous ? "Manifestação Anônima" : m.citizenName ?? "Cidadão"}
                </p>
                {m.responseText && (
                  <p className="mt-2 rounded bg-emerald-50 p-2 text-xs text-emerald-950">
                    Resposta: {m.responseText}
                  </p>
                )}
                {canManageTransparency && m.status !== "RESPONDED" && (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      placeholder="Digite a resposta da Ouvidoria..."
                      value={ouvDrafts[m.id] ?? ""}
                      onChange={(e) =>
                        setOuvDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      className="min-h-[38px] flex-1 rounded border border-line px-2.5 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={respondingId === m.id}
                      onClick={() => handleRespondOuvidoria(m.id)}
                    >
                      Responder
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Checklist Completo dos Critérios PNTP 2026 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Matriz Completa PNTP 2026 ({initialScorecard.totalCriteria} Critérios Auditáveis)
          </CardTitle>
          <CardDescription>
            Pesos: Disponibilidade (30%) + Atualidade (30%) + Série 2023–2026 (20%) + Gravação (10%) + Filtros (10%).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable caption="Checklist de critérios PNTP 2026 da Câmara Municipal">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Código</TableHeaderCell>
                <TableHeaderCell>Nível</TableHeaderCell>
                <TableHeaderCell>Critério</TableHeaderCell>
                <TableHeaderCell>Atualização Real</TableHeaderCell>
                <TableHeaderCell>Nota</TableHeaderCell>
                <TableHeaderCell>Semáforo</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {initialScorecard.criteria.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono font-bold">
                    <Link
                      href={`/transparencia/criterio/${c.code}`}
                      className="text-civic-800 hover:underline"
                    >
                      {c.code}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant={c.level === "ESSENTIAL" ? "diamond" : "slate"}>
                      {labelPtBr(c.level)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-ink">{c.title}</p>
                    <p className="text-xs text-ink-muted">{c.ownerSector}</p>
                  </TableCell>
                  <TableCell className="text-xs">{formatDateBR(c.lastRealUpdatedAt)}</TableCell>
                  <TableCell className="font-bold">{c.totalScore}%</TableCell>
                  <TableCell>
                    <Badge variant={SEVERITY_BADGE[c.alertStatus]}>{labelPtBr(c.alertStatus)}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </DataTable>
        </CardContent>
      </Card>
    </div>
  );
}

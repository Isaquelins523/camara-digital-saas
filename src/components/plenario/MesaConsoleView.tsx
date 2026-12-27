"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Gavel,
  ListOrdered,
  Mic,
  Play,
  Pause,
  Plus,
  QrCode,
  Radio,
  Scale,
  ShieldAlert,
  Square,
  Tv,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import {
  ATTENDANCE_STATUS_LABELS,
  QUORUM_TYPE_LABELS,
  SESSION_PHASE_LABELS,
  SESSION_STATUS_LABELS,
  TV_MODE_LABELS,
  VOTE_CHOICE_LABELS,
  VOTING_RESULT_LABELS,
  VOTING_STATUS_LABELS,
  type MesaSnapshot,
} from "@/lib/plenary/types";
import { usePlenaryStream } from "./usePlenaryStream";
import type {
  AttendanceStatus,
  PlenaryVoteChoice,
  SessionPhase,
  TvDisplayMode,
} from "@prisma/client";

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const PHASES: SessionPhase[] = [
  "PEQUENO_EXPEDIENTE",
  "GRANDE_EXPEDIENTE",
  "ORDEM_DO_DIA",
  "CONSIDERACOES_FINAIS",
];

const TV_MODES: TvDisplayMode[] = ["IDLE", "QUORUM", "DISCUSSION", "VOTING", "RESULT"];

export function MesaConsoleView({ initialSnapshot }: { initialSnapshot: MesaSnapshot }) {
  const [snapshot, setSnapshot] = useState<MesaSnapshot>(initialSnapshot);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    initialSnapshot.session?.id ?? ""
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "danger" | "info";
    message: string;
  } | null>(null);

  // Tribuna state
  const [speakerId, setSpeakerId] = useState<string>(
    initialSnapshot.session?.tribune.speakerId ??
      initialSnapshot.councilors[0]?.councilorId ??
      ""
  );
  const [speechType, setSpeechType] = useState<string>(
    initialSnapshot.config.tribuneSpeechOptions[0]?.key ?? "discussaoPlMin"
  );
  const [customMinutes, setCustomMinutes] = useState<number | null>(null);
  const [customMinutesInput, setCustomMinutesInput] = useState<string>("");
  const [snapshotReceivedAtMs, setSnapshotReceivedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Contingência state
  const [contingencyCouncilorId, setContingencyCouncilorId] = useState<string>(
    initialSnapshot.councilors[0]?.councilorId ?? ""
  );
  const [contingencyAttendanceStatus, setContingencyAttendanceStatus] =
    useState<AttendanceStatus>("PRESENT");
  const [contingencyVoteChoice, setContingencyVoteChoice] =
    useState<PlenaryVoteChoice>("YES");
  const [contingencyJustification, setContingencyJustification] = useState<string>("");

  const refreshState = useCallback(
    async (sessionIdOverride?: string) => {
      const targetId = sessionIdOverride ?? selectedSessionId;
      const query = targetId ? `?sessionId=${encodeURIComponent(targetId)}` : "";
      const res = await fetch(`/api/plenario/mesa/state${query}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as MesaSnapshot;
        const now = Date.now();
        setSnapshot(data);
        setSnapshotReceivedAtMs(now);
        setNowMs(now);
        if (data.session?.id) {
          setSelectedSessionId(data.session.id);
        }
      }
    },
    [selectedSessionId]
  );

  const { connectionState } = usePlenaryStream({
    sessionId: selectedSessionId || undefined,
    onSnapshot: () => {
      void refreshState();
      setNowMs(Date.now());
    },
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const callMesaApi = async (
    label: string,
    url: string,
    body: Record<string, unknown>,
    successMsg?: string
  ) => {
    setBusyAction(label);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: "danger",
          message: (json as { error?: string }).error ?? "Falha ao executar ação na Mesa.",
        });
      } else {
        setFeedback({
          type: "success",
          message: successMsg ?? "Operação registrada e sincronizada com o Painel TV.",
        });
        await refreshState();
      }
    } catch {
      setFeedback({
        type: "danger",
        message: "Erro de rede ao comunicar com o servidor.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const session = snapshot.session;
  const activeItem = snapshot.activeAgendaItem;

  const tribune = session?.tribune;
  const elapsedSinceSnapshot = tribune?.running
    ? Math.max(0, Math.floor((nowMs - snapshotReceivedAtMs) / 1000))
    : 0;
  const tribuneSecondsLeft = tribune
    ? Math.max(0, tribune.remainingSeconds - elapsedSinceSnapshot)
    : 0;
  const tribuneAllocatedSeconds = tribune?.allocatedSeconds ?? tribune?.durationSeconds ?? 0;
  const tribuneUsedLive = tribune?.speakerId
    ? tribune.usedSecondsLive + elapsedSinceSnapshot
    : 0;
  const hasActiveSpeaker = Boolean(tribune?.speakerId);
  const isTribuneOvertime =
    hasActiveSpeaker && (Boolean(tribune?.isOvertime) || tribuneSecondsLeft === 0);
  const tribuneRemainingPct =
    tribuneAllocatedSeconds > 0
      ? Math.max(0, Math.min(100, (tribuneSecondsLeft / tribuneAllocatedSeconds) * 100))
      : 0;

  const buildStartPayload = (targetSpeakerId: string) => ({
    sessionId: session?.id ?? "",
    action: "start",
    speakerId: targetSpeakerId,
    speechType,
    ...(customMinutes !== null ? { customMinutes } : {}),
  });

  const sortedSpeechRanking = [...snapshot.councilors].sort((a, b) => {
    const aSec = a.isSpeakingNow ? a.totalSpeechSeconds + elapsedSinceSnapshot : a.totalSpeechSeconds;
    const bSec = b.isSpeakingNow ? b.totalSpeechSeconds + elapsedSinceSnapshot : b.totalSpeechSeconds;
    if (bSec !== aSec) return bSec - aSec;
    return a.parliamentaryName.localeCompare(b.parliamentaryName, "pt-BR");
  });

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Mesa Diretora */}
      <div className="rounded-2xl border border-line bg-surface-elevated p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="navy" dot>
                Mesa Diretora
              </Badge>
              <Badge variant={connectionState === "connected" ? "green" : "yellow"} dot>
                <Radio className="h-3 w-3" aria-hidden="true" />
                {connectionState === "connected" ? "Tempo Real SSE Ativo" : "Reconectando SSE"}
              </Badge>
              {session && (
                <Badge variant="diamond">
                  {SESSION_STATUS_LABELS[session.status]} • {SESSION_PHASE_LABELS[session.currentPhase]}
                </Badge>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
              Controle do Plenário — {snapshot.chamber.name}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Gestão regimental de abertura, fases, lista de presença QR, tribuna, votações e contingência auditada.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Selecionar Sessão Legislativa"
              value={selectedSessionId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedSessionId(id);
                void refreshState(id);
              }}
              className="min-h-[44px] rounded-xl border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink transition-all focus:border-civic-600 focus:bg-white focus:ring-4 focus:ring-civic-600/15"
            >
              {snapshot.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.number}ª Sessão/{s.year} — {SESSION_STATUS_LABELS[s.status]}
                </option>
              ))}
            </select>

            <Link
              href={session ? `/painel-tv?sessionId=${encodeURIComponent(session.id)}` : "/painel-tv"}
              target="_blank"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-civic-900 px-4 py-2 text-sm font-bold text-white shadow-sm transition-all hover:bg-civic-800 active:scale-[0.98]"
            >
              <Tv className="h-4 w-4" aria-hidden="true" />
              Abrir Painel TV
            </Link>
          </div>
        </div>
      </div>

      {feedback && (
        <AlertBanner
          variant={feedback.type}
          title={feedback.type === "danger" ? "Atenção Regimental" : "Operação Confirmada"}
        >
          {feedback.message}
        </AlertBanner>
      )}

      {!session ? (
        <AlertBanner variant="info" title="Nenhuma sessão encontrada">
          Cadastre ou agende uma sessão legislativa no módulo Legislativo para operá-la aqui.
        </AlertBanner>
      ) : (
        <>
          {/* 1. Ciclo de Vida da Sessão, Fases, Lista QR e TV */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Gavel className="h-5 w-5 text-civic-800" aria-hidden="true" />
                {session.title}
              </CardTitle>
              <CardDescription>
                Quórum em plenário: <strong>{snapshot.quorum.presentCount}/{snapshot.quorum.totalCouncilors}</strong>{" "}
                (Abertura mín. {snapshot.quorum.openingQuorumMin} • Deliberação mín.{" "}
                {snapshot.quorum.deliberationQuorumMin})
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {session.status === "SCHEDULED" && (
                  <Button
                    variant="success"
                    disabled={busyAction !== null}
                    onClick={() =>
                      callMesaApi(
                        "open-session",
                        "/api/plenario/mesa/session",
                        { sessionId: session.id, action: "open" },
                        "Sessão Legislativa aberta com quórum regimental."
                      )
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Abrir Sessão (Quórum ≥{snapshot.quorum.openingQuorumMin})
                  </Button>
                )}

                {session.status !== "CLOSED" && (
                  <Button
                    variant={session.attendanceOpen ? "danger" : "primary"}
                    disabled={busyAction !== null}
                    onClick={() =>
                      callMesaApi(
                        "toggle-attendance",
                        "/api/plenario/mesa/session",
                        {
                          sessionId: session.id,
                          action: "toggle_attendance",
                          attendanceOpen: !session.attendanceOpen,
                        },
                        !session.attendanceOpen
                          ? "Lista de presença aberta e QR Code rotativo ativado."
                          : "Lista de presença fechada."
                      )
                    }
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    {session.attendanceOpen
                      ? "Fechar Lista de Presença (QR)"
                      : "Abrir Lista de Presença (QR)"}
                  </Button>
                )}

                {session.attendanceOpen && session.currentQrShortCode && (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950">
                    <span>Código QR Atual:</span>
                    <code className="font-mono text-sm font-black tracking-wider">
                      {session.currentQrShortCode}
                    </code>
                  </div>
                )}

                {session.status !== "SCHEDULED" && session.status !== "CLOSED" && (
                  <Button
                    variant="outline"
                    disabled={busyAction !== null}
                    onClick={() =>
                      callMesaApi(
                        "close-session",
                        "/api/plenario/mesa/session",
                        { sessionId: session.id, action: "close" },
                        "Sessão Legislativa encerrada."
                      )
                    }
                  >
                    Encerrar Sessão
                  </Button>
                )}
              </div>

              {/* Fases Regimentais (Art. 131-135) */}
              <div>
                <p className="mb-1.5 text-xs font-bold uppercase text-ink-muted">
                  Fase da Sessão (RI Art. 131–135)
                </p>
                <div className="flex flex-wrap gap-2">
                  {PHASES.map((phase) => (
                    <Button
                      key={phase}
                      size="sm"
                      variant={session.currentPhase === phase ? "primary" : "outline"}
                      disabled={
                        busyAction !== null ||
                        session.status === "SCHEDULED" ||
                        session.status === "CLOSED"
                      }
                      onClick={() =>
                        callMesaApi(
                          `phase-${phase}`,
                          "/api/plenario/mesa/session",
                          { sessionId: session.id, action: "set_phase", phase },
                          `Fase alterada para ${SESSION_PHASE_LABELS[phase]}.`
                        )
                      }
                    >
                      {SESSION_PHASE_LABELS[phase]}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Modo do Painel TV */}
              <div>
                <p className="mb-1.5 text-xs font-bold uppercase text-ink-muted">
                  Modo de Exibição do Painel TV
                </p>
                <div className="flex flex-wrap gap-2">
                  {TV_MODES.map((mode) => (
                    <Button
                      key={mode}
                      size="sm"
                      variant={session.tvMode === mode ? "secondary" : "outline"}
                      disabled={busyAction !== null}
                      onClick={() =>
                        callMesaApi(
                          `tv-${mode}`,
                          "/api/plenario/mesa/session",
                          { sessionId: session.id, action: "set_tv_mode", tvMode: mode },
                          `Painel TV alterado para ${TV_MODE_LABELS[mode]}.`
                        )
                      }
                    >
                      {TV_MODE_LABELS[mode]}
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 2. Tribuna + Ordem do Dia */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Controle da Tribuna & Fila de Oradores */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-5 w-5 text-amber-700" aria-hidden="true" />
                  Cronômetro da Tribuna &amp; Fila de Oradores
                </CardTitle>
                <CardDescription>
                  Tempos regimentais (Art. 156 +1/3 Líder Art. 82), tempo personalizado, prorrogações e fila ao vivo.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Display do Orador Ativo */}
                <div
                  className={`rounded-xl border p-4 transition-colors ${
                    isTribuneOvertime
                      ? "border-red-400 bg-red-50"
                      : hasActiveSpeaker && tribuneSecondsLeft <= 60
                        ? "border-amber-400 bg-amber-50"
                        : hasActiveSpeaker
                          ? "border-emerald-300 bg-emerald-50/70"
                          : "border-line bg-surface-muted/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isTribuneOvertime ? (
                          <Badge variant="red" dot>
                            Tempo Esgotado
                          </Badge>
                        ) : hasActiveSpeaker ? (
                          <Badge variant={tribune?.running ? "green" : "yellow"} dot>
                            {tribune?.running ? "No Microfone" : "Pausado"}
                          </Badge>
                        ) : null}
                        {tribune?.leaderBonusApplied && (
                          <Badge variant="yellow">Líder +1/3</Badge>
                        )}
                        {(tribune?.extraSeconds ?? 0) > 0 && (
                          <Badge variant="diamond">
                            +{formatMmSs(tribune?.extraSeconds ?? 0)} extra
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 truncate text-sm font-extrabold text-ink">
                        {tribune?.speakerName ?? "Nenhum orador ativo"}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {tribune?.speechType ?? "Selecione orador ou chame o próximo da fila"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={`font-mono text-3xl font-black tabular-nums ${
                          isTribuneOvertime
                            ? "text-red-700"
                            : hasActiveSpeaker && tribuneSecondsLeft <= 30
                              ? "text-red-700"
                              : "text-civic-950"
                        }`}
                      >
                        {formatMmSs(tribuneSecondsLeft)}
                      </p>
                      {hasActiveSpeaker && (
                        <p className="text-[11px] font-semibold text-ink-muted tabular-nums">
                          Usado: {formatMmSs(tribuneUsedLive)}
                        </p>
                      )}
                    </div>
                  </div>

                  {hasActiveSpeaker && (
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isTribuneOvertime || tribuneSecondsLeft <= 30
                            ? "bg-red-600"
                            : tribuneSecondsLeft <= 60
                              ? "bg-amber-500"
                              : "bg-emerald-600"
                        }`}
                        style={{ width: isTribuneOvertime ? "100%" : `${tribuneRemainingPct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Controles Rápidos ao Vivo (+1 min / +2 min / Pausar / Retomar / Encerrar) */}
                {hasActiveSpeaker && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyAction !== null || !tribune?.running || isTribuneOvertime}
                      onClick={() =>
                        callMesaApi(
                          "tribune-pause",
                          "/api/plenario/mesa/tribune",
                          { sessionId: session.id, action: "pause" },
                          "Cronômetro pausado."
                        )
                      }
                    >
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Pausar
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={
                        busyAction !== null ||
                        Boolean(tribune?.running) ||
                        tribuneSecondsLeft <= 0
                      }
                      onClick={() =>
                        callMesaApi(
                          "tribune-resume",
                          "/api/plenario/mesa/tribune",
                          { sessionId: session.id, action: "resume" },
                          "Cronômetro retomado."
                        )
                      }
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Retomar
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyAction !== null || session.status === "CLOSED"}
                      onClick={() =>
                        callMesaApi(
                          "tribune-extend-60",
                          "/api/plenario/mesa/tribune",
                          { sessionId: session.id, action: "extend", extraSeconds: 60 },
                          "Prorrogação de +1 minuto concedida ao orador."
                        )
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      +1 min
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyAction !== null || session.status === "CLOSED"}
                      onClick={() =>
                        callMesaApi(
                          "tribune-extend-120",
                          "/api/plenario/mesa/tribune",
                          { sessionId: session.id, action: "extend", extraSeconds: 120 },
                          "Prorrogação de +2 minutos concedida ao orador."
                        )
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      +2 min
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busyAction !== null}
                      onClick={() =>
                        callMesaApi(
                          "tribune-stop",
                          "/api/plenario/mesa/tribune",
                          { sessionId: session.id, action: "stop" },
                          "Fala encerrada e tempo real gravado no histórico e na Ata."
                        )
                      }
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Encerrar Fala
                    </Button>
                  </div>
                )}

                {/* Seleção de Orador + Regimental ou Tempo Personalizado */}
                <div className="space-y-3 border-t border-line pt-3">
                  <div>
                    <label htmlFor="tribune-speaker" className="block text-xs font-bold text-ink">
                      Orador(a)
                    </label>
                    <select
                      id="tribune-speaker"
                      value={speakerId}
                      onChange={(e) => setSpeakerId(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                    >
                      {snapshot.councilors.map((c) => (
                        <option key={c.councilorId} value={c.councilorId}>
                          {c.parliamentaryName} ({c.party})
                          {c.isPartyLeader ? " — Líder (+1/3)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="tribune-type" className="block text-xs font-bold text-ink">
                      Tipo de Pronunciamento
                    </label>
                    <select
                      id="tribune-type"
                      value={speechType}
                      onChange={(e) => setSpeechType(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                    >
                      {snapshot.config.tribuneSpeechOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label} — {opt.minutes} min
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Botões Rápidos de Tempo (Regimental ou Personalizado) */}
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-ink">
                      Duração da Fala (Regimental ou Personalizada)
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={customMinutes === null ? "primary" : "outline"}
                        onClick={() => {
                          setCustomMinutes(null);
                          setCustomMinutesInput("");
                        }}
                      >
                        Regimental
                      </Button>
                      {[3, 5, 10, 15].map((mins) => (
                        <Button
                          key={mins}
                          size="sm"
                          variant={customMinutes === mins ? "primary" : "outline"}
                          onClick={() => {
                            setCustomMinutes(mins);
                            setCustomMinutesInput(String(mins));
                          }}
                        >
                          {mins} min
                        </Button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        aria-label="Tempo personalizado em minutos"
                        placeholder="Min"
                        value={customMinutesInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setCustomMinutesInput(raw);
                          const parsed = Number(raw);
                          if (raw && Number.isFinite(parsed) && parsed >= 1 && parsed <= 60) {
                            setCustomMinutes(Math.round(parsed));
                          } else {
                            setCustomMinutes(null);
                          }
                        }}
                        className="min-h-[36px] w-20 rounded-lg border border-line bg-surface-elevated px-2.5 py-1 text-xs font-semibold text-ink tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="success"
                      disabled={busyAction !== null || session.status === "CLOSED" || !speakerId}
                      onClick={() =>
                        callMesaApi(
                          "tribune-start",
                          "/api/plenario/mesa/tribune",
                          buildStartPayload(speakerId),
                          "Cronômetro da tribuna iniciado e sincronizado na TV."
                        )
                      }
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Iniciar Fala
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busyAction !== null || session.status === "CLOSED" || !speakerId}
                      onClick={() =>
                        callMesaApi(
                          "tribune-queue-add",
                          "/api/plenario/mesa/tribune",
                          {
                            sessionId: session.id,
                            action: "queue_add",
                            speakerId,
                            speechType,
                          },
                          "Vereador inscrito na fila de oradores."
                        )
                      }
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Inscrever na Fila
                    </Button>
                  </div>
                </div>

                {/* Painel da Fila de Oradores */}
                <div className="space-y-2.5 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-civic-950">
                      <ListOrdered className="h-4 w-4 text-amber-700" aria-hidden="true" />
                      Fila de Oradores ({snapshot.speechQueue.length})
                    </p>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={
                        busyAction !== null ||
                        session.status === "CLOSED" ||
                        snapshot.speechQueue.length === 0
                      }
                      onClick={() =>
                        callMesaApi(
                          "tribune-call-next",
                          "/api/plenario/mesa/tribune",
                          {
                            sessionId: session.id,
                            action: "queue_call_next",
                            ...(customMinutes !== null ? { customMinutes } : {}),
                          },
                          "Próximo orador da fila chamado à tribuna."
                        )
                      }
                    >
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      Chamar Próximo
                    </Button>
                  </div>

                  {snapshot.speechQueue.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink-muted">
                      Nenhum vereador inscrito na fila. Vereadores também podem pedir a palavra pelo celular.
                    </p>
                  ) : (
                    <ol className="space-y-1.5">
                      {snapshot.speechQueue.map((entry, idx) => (
                        <li
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-ink">
                              {idx + 1}º {entry.parliamentaryName} ({entry.party})
                            </p>
                            <p className="truncate text-[11px] text-ink-muted">
                              {entry.speechType}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Remover ${entry.parliamentaryName} da fila`}
                              disabled={busyAction !== null}
                              onClick={() =>
                                callMesaApi(
                                  `queue-remove-${entry.id}`,
                                  "/api/plenario/mesa/tribune",
                                  {
                                    sessionId: session.id,
                                    action: "queue_remove",
                                    queueEntryId: entry.id,
                                  },
                                  `${entry.parliamentaryName} removido(a) da fila de oradores.`
                                )
                              }
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Ordem do Dia & Controle de Votação */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Scale className="h-5 w-5 text-legislative-700" aria-hidden="true" />
                  Ordem do Dia &amp; Deliberações Nominais
                </CardTitle>
                <CardDescription>
                  Abertura de votação exige a sessão na fase <strong>Ordem do Dia</strong> (RI Art. 134).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {session.currentPhase !== "ORDEM_DO_DIA" && (
                  <AlertBanner variant="warning" title="Sessão fora da Ordem do Dia">
                    Altere a fase da sessão para <strong>Ordem do Dia</strong> antes de abrir votações nominais.
                  </AlertBanner>
                )}

                {snapshot.agendaItems.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    Nenhum item incluído na pauta desta sessão.
                  </p>
                ) : (
                  snapshot.agendaItems.map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 ${
                        activeItem?.id === item.id
                          ? "border-civic-700 bg-civic-50/40"
                          : "border-line bg-surface-elevated"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="navy">
                              #{item.orderIndex} • {item.proposition.protocolNumber}
                            </Badge>
                            <Badge variant="slate">
                              {item.turnNumber}º Turno • {QUORUM_TYPE_LABELS[item.quorumType]}
                            </Badge>
                            <Badge
                              variant={
                                item.votingStatus === "VOTING_OPEN"
                                  ? "green"
                                  : item.result === "TIED"
                                    ? "orange"
                                    : item.votingStatus === "PROCLAIMED"
                                      ? "diamond"
                                      : "slate"
                              }
                            >
                              {VOTING_STATUS_LABELS[item.votingStatus]}
                              {item.result ? ` — ${VOTING_RESULT_LABELS[item.result]}` : ""}
                            </Badge>
                          </div>
                          <p className="mt-2 text-sm font-bold text-ink">
                            {item.proposition.summary}
                          </p>
                          <p className="mt-1 text-xs text-ink-muted">
                            Placar: <strong>{item.yesCount} SIM</strong> •{" "}
                            <strong>{item.noCount} NÃO</strong> •{" "}
                            <strong>{item.abstainCount} ABST.</strong> •{" "}
                            <strong>{item.impededCount} IMPED.</strong>
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyAction !== null}
                          onClick={() =>
                            callMesaApi(
                              `focus-${item.id}`,
                              "/api/plenario/mesa/session",
                              {
                                sessionId: session.id,
                                action: "set_tv_mode",
                                tvMode:
                                  item.votingStatus === "VOTING_OPEN"
                                    ? "VOTING"
                                    : item.votingStatus === "PROCLAIMED" ||
                                        item.votingStatus === "VOTING_CLOSED"
                                      ? "RESULT"
                                      : "DISCUSSION",
                                activeAgendaItemId: item.id,
                              },
                              `Matéria ${item.proposition.protocolNumber} exibida no Painel TV.`
                            )
                          }
                        >
                          Projetar na TV
                        </Button>

                        {(item.votingStatus === "PENDING" ||
                          item.votingStatus === "IN_DISCUSSION") && (
                          <Button
                            size="sm"
                            variant="success"
                            disabled={
                              busyAction !== null ||
                              session.currentPhase !== "ORDEM_DO_DIA"
                            }
                            onClick={() =>
                              callMesaApi(
                                `open-vote-${item.id}`,
                                "/api/plenario/mesa/voting/open",
                                { agendaItemId: item.id },
                                `Votação aberta para ${item.proposition.protocolNumber}.`
                              )
                            }
                          >
                            Abrir Votação
                          </Button>
                        )}

                        {item.votingStatus === "VOTING_OPEN" && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyAction !== null}
                            onClick={() =>
                              callMesaApi(
                                `close-vote-${item.id}`,
                                "/api/plenario/mesa/voting/close",
                                { agendaItemId: item.id },
                                `Votação encerrada para ${item.proposition.protocolNumber}.`
                              )
                            }
                          >
                            Encerrar Votação
                          </Button>
                        )}

                        {item.votingStatus === "VOTING_CLOSED" && (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyAction !== null || item.result === "TIED"}
                            onClick={() =>
                              callMesaApi(
                                `proclaim-${item.id}`,
                                "/api/plenario/mesa/voting/proclaim",
                                { agendaItemId: item.id },
                                `Resultado proclamado para ${item.proposition.protocolNumber}.`
                              )
                            }
                          >
                            Proclamar Resultado
                          </Button>
                        )}
                      </div>

                      {/* Voto de Minerva do Presidente (Art. 33) */}
                      {item.votingStatus === "VOTING_CLOSED" &&
                        item.result === "TIED" &&
                        !item.presidentVoted && (
                          <div className="mt-3 rounded-lg border-2 border-amber-400 bg-amber-50 p-3">
                            <p className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                              EMPATE DETECTADO — Registre o Voto de Minerva do Presidente (Art. 33):
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="success"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  callMesaApi(
                                    `tiebreak-yes-${item.id}`,
                                    "/api/plenario/mesa/vote/tiebreak",
                                    { agendaItemId: item.id, vote: "YES" },
                                    "Voto de Minerva (SIM) registrado. Agora proclame o resultado."
                                  )
                                }
                              >
                                Voto de Minerva: SIM
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  callMesaApi(
                                    `tiebreak-no-${item.id}`,
                                    "/api/plenario/mesa/vote/tiebreak",
                                    { agendaItemId: item.id, vote: "NO" },
                                    "Voto de Minerva (NÃO) registrado. Agora proclame o resultado."
                                  )
                                }
                              >
                                Voto de Minerva: NÃO
                              </Button>
                            </div>
                          </div>
                        )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* 3. Grade dos 9 Vereadores + Contingência Auditada da Mesa */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="h-5 w-5 text-civic-800" aria-hidden="true" />
                  Presença &amp; Voto Nominal em Tempo Real
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {snapshot.councilors.map((c) => {
                    const liveSec = c.isSpeakingNow
                      ? c.totalSpeechSeconds + elapsedSinceSnapshot
                      : c.totalSpeechSeconds;
                    const isPresentOrImpeded =
                      c.attendanceStatus === "PRESENT" || c.attendanceStatus === "IMPEDED";

                    return (
                      <div
                        key={c.councilorId}
                        className={`flex flex-col justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                          c.isSpeakingNow
                            ? "border-emerald-400 bg-emerald-50/70"
                            : "border-line bg-surface-elevated"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-ink">{c.parliamentaryName}</p>
                            <p className="truncate text-ink-muted">
                              {c.party}
                              {c.boardRole === "PRESIDENT" ? " • Presidente" : ""}
                              {c.isPartyLeader ? " • Líder" : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <Badge
                              variant={
                                c.attendanceStatus === "PRESENT"
                                  ? "green"
                                  : c.attendanceStatus === "IMPEDED"
                                    ? "orange"
                                    : "slate"
                              }
                            >
                              {ATTENDANCE_STATUS_LABELS[c.attendanceStatus]}
                            </Badge>
                            {c.vote && (
                              <Badge
                                variant={
                                  c.vote === "YES"
                                    ? "green"
                                    : c.vote === "NO"
                                      ? "red"
                                      : "yellow"
                                }
                              >
                                Voto: {VOTE_CHOICE_LABELS[c.vote]}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-ink-muted tabular-nums">
                            <Mic className="h-3 w-3 text-amber-700" aria-hidden="true" />
                            {formatMmSs(liveSec)} ({c.speechesCount}{" "}
                            {c.speechesCount === 1 ? "fala" : "falas"})
                          </span>
                          {c.isSpeakingNow ? (
                            <Badge variant="green" dot>
                              Na Tribuna
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant={isPresentOrImpeded ? "secondary" : "outline"}
                              disabled={busyAction !== null || session.status === "CLOSED"}
                              onClick={() => {
                                setSpeakerId(c.councilorId);
                                void callMesaApi(
                                  `give-floor-${c.councilorId}`,
                                  "/api/plenario/mesa/tribune",
                                  buildStartPayload(c.councilorId),
                                  `Palavra concedida a ${c.parliamentaryName}.`
                                );
                              }}
                            >
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                              Dar a Palavra
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldAlert className="h-5 w-5 text-amber-700" aria-hidden="true" />
                  Contingência Auditada (Mesa Diretora)
                </CardTitle>
                <CardDescription>
                  Para falha de dispositivo ou declaração de impedimento (Art. 161). Exige justificativa gravada no AuditLog.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <label htmlFor="cont-councilor" className="block text-xs font-bold text-ink">
                    Vereador(a)
                  </label>
                  <select
                    id="cont-councilor"
                    value={contingencyCouncilorId}
                    onChange={(e) => setContingencyCouncilorId(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                  >
                    {snapshot.councilors.map((c) => (
                      <option key={c.councilorId} value={c.councilorId}>
                        {c.parliamentaryName} ({c.party})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cont-just" className="block text-xs font-bold text-ink">
                    Justificativa Obrigatória (AuditLog)
                  </label>
                  <textarea
                    id="cont-just"
                    rows={2}
                    value={contingencyJustification}
                    onChange={(e) => setContingencyJustification(e.target.value)}
                    placeholder="Ex.: Oscilação no Wi-Fi do celular do parlamentar ou impedimento regimental Art. 161..."
                    className="mt-1 w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                  />
                </div>

                <div className="rounded-lg border border-line/70 bg-surface-muted/50 p-3 space-y-2">
                  <p className="text-xs font-bold text-ink">1. Registrar Presença / Impedimento</p>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Status de presença em contingência"
                      value={contingencyAttendanceStatus}
                      onChange={(e) =>
                        setContingencyAttendanceStatus(e.target.value as AttendanceStatus)
                      }
                      className="min-h-[40px] flex-1 rounded-lg border border-line bg-surface-elevated px-2 text-xs text-ink"
                    >
                      <option value="PRESENT">Presente (Contingência)</option>
                      <option value="IMPEDED">Impedido (Art. 161)</option>
                      <option value="JUSTIFIED_ABSENCE">Falta Justificada</option>
                      <option value="ABSENT">Ausente</option>
                    </select>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busyAction !== null}
                      onClick={() =>
                        callMesaApi(
                          "cont-attendance",
                          "/api/plenario/mesa/attendance/contingency",
                          {
                            sessionId: session.id,
                            councilorId: contingencyCouncilorId,
                            status: contingencyAttendanceStatus,
                            justification: contingencyJustification,
                          },
                          "Presença/impedimento registrado em contingência com auditoria."
                        )
                      }
                    >
                      Registrar Presença
                    </Button>
                  </div>
                </div>

                {activeItem && activeItem.votingStatus === "VOTING_OPEN" && (
                  <div className="rounded-lg border border-line/70 bg-surface-muted/50 p-3 space-y-2">
                    <p className="text-xs font-bold text-ink">
                      2. Voto em Contingência ({activeItem.proposition.protocolNumber})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="Voto em contingência"
                        value={contingencyVoteChoice}
                        onChange={(e) =>
                          setContingencyVoteChoice(e.target.value as PlenaryVoteChoice)
                        }
                        className="min-h-[40px] flex-1 rounded-lg border border-line bg-surface-elevated px-2 text-xs text-ink"
                      >
                        <option value="YES">SIM</option>
                        <option value="NO">NÃO</option>
                        <option value="ABSTAIN">ABSTENÇÃO</option>
                        <option value="IMPEDED">IMPEDIDO (Art. 161)</option>
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyAction !== null}
                        onClick={() =>
                          callMesaApi(
                            "cont-vote",
                            "/api/plenario/mesa/vote/contingency",
                            {
                              agendaItemId: activeItem.id,
                              councilorId: contingencyCouncilorId,
                              vote: contingencyVoteChoice,
                              justification: contingencyJustification,
                            },
                            "Voto em contingência registrado na Trilha de Auditoria."
                          )
                        }
                      >
                        Registrar Voto
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* 4. Resumo de Tempo de Fala por Vereador na Sessão */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mic className="h-5 w-5 text-amber-700" aria-hidden="true" />
                Tempo de Fala por Vereador na Sessão
              </CardTitle>
              <CardDescription>
                Acumulado em tempo real para conferência da Mesa Diretora e geração automática da Ata.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wider text-ink-muted">
                      <th className="px-3 py-2 font-bold">Parlamentar</th>
                      <th className="px-3 py-2 font-bold">Partido</th>
                      <th className="px-3 py-2 font-bold">Situação</th>
                      <th className="px-3 py-2 text-right font-bold">Falas</th>
                      <th className="px-3 py-2 text-right font-bold">Tempo Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {sortedSpeechRanking.map((c) => {
                      const liveSec = c.isSpeakingNow
                        ? c.totalSpeechSeconds + elapsedSinceSnapshot
                        : c.totalSpeechSeconds;
                      return (
                        <tr
                          key={c.councilorId}
                          className={c.isSpeakingNow ? "bg-emerald-50/70" : undefined}
                        >
                          <td className="px-3 py-2.5 font-bold text-ink">
                            {c.parliamentaryName}
                          </td>
                          <td className="px-3 py-2.5 text-ink-muted">{c.party}</td>
                          <td className="px-3 py-2.5">
                            {c.isSpeakingNow ? (
                              <Badge variant="green" dot>
                                Falando Agora
                              </Badge>
                            ) : c.isInSpeechQueue ? (
                              <Badge variant="yellow">Na Fila</Badge>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-ink">
                            {c.speechesCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-extrabold tabular-nums text-civic-950">
                            {formatMmSs(liveSec)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

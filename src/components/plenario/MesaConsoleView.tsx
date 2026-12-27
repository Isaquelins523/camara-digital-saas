"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Gavel,
  Play,
  Pause,
  QrCode,
  Radio,
  Scale,
  ShieldAlert,
  Square,
  Tv,
  Users,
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
        setSnapshot(data);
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
  let tribuneSecondsLeft = tribune?.remainingSeconds ?? 0;
  if (tribune?.running && tribune.startedAt) {
    const elapsed = Math.max(
      0,
      Math.floor((nowMs - new Date(tribune.startedAt).getTime()) / 1000)
    );
    tribuneSecondsLeft = Math.max(0, tribune.remainingSeconds - elapsed);
  }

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
            {/* Controle da Tribuna */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-5 w-5 text-amber-700" aria-hidden="true" />
                  Cronômetro Oficial da Tribuna
                </CardTitle>
                <CardDescription>
                  Tempos regimentais (Art. 156) com acréscimo automático de +1/3 para Líderes Partidários (Art. 82).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-line bg-surface-muted/70 px-4 py-3">
                  <div>
                    <p className="text-sm font-bold text-ink">
                      {tribune?.speakerName ?? "Nenhum orador ativo"}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {tribune?.speechType ?? "Selecione orador e modalidade abaixo"}
                    </p>
                  </div>
                  <p className="font-mono text-3xl font-black tabular-nums text-civic-950">
                    {formatMmSs(tribuneSecondsLeft)}
                  </p>
                </div>

                <div className="space-y-3">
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
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="success"
                    disabled={busyAction !== null || session.status === "CLOSED"}
                    onClick={() =>
                      callMesaApi(
                        "tribune-start",
                        "/api/plenario/mesa/tribune",
                        {
                          sessionId: session.id,
                          action: "start",
                          speakerId,
                          speechType,
                        },
                        "Cronômetro da tribuna iniciado."
                      )
                    }
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Iniciar
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busyAction !== null || !tribune?.running}
                    onClick={() =>
                      callMesaApi(
                        "tribune-pause",
                        "/api/plenario/mesa/tribune",
                        { sessionId: session.id, action: "pause" },
                        "Cronômetro pausado."
                      )
                    }
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pausar
                  </Button>
                  <Button
                    variant="primary"
                    disabled={
                      busyAction !== null ||
                      Boolean(tribune?.running) ||
                      (tribune?.remainingSeconds ?? 0) <= 0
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
                    Retomar
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busyAction !== null}
                    onClick={() =>
                      callMesaApi(
                        "tribune-stop",
                        "/api/plenario/mesa/tribune",
                        { sessionId: session.id, action: "stop" },
                        "Fala na tribuna encerrada."
                      )
                    }
                  >
                    <Square className="h-4 w-4" aria-hidden="true" />
                    Zerar
                  </Button>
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
                <div className="grid gap-2 sm:grid-cols-2">
                  {snapshot.councilors.map((c) => (
                    <div
                      key={c.councilorId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-ink">{c.parliamentaryName}</p>
                        <p className="text-ink-muted">
                          {c.party}
                          {c.boardRole === "PRESIDENT" ? " • Presidente" : ""}
                          {c.isPartyLeader ? " • Líder" : ""}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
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
                  ))}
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
        </>
      )}
    </div>
  );
}

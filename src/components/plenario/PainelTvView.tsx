"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Gavel,
  ListOrdered,
  Mic,
  QrCode,
  Radio,
  Scale,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import {
  ATTENDANCE_STATUS_LABELS,
  QUORUM_TYPE_LABELS,
  SESSION_PHASE_LABELS,
  SESSION_STATUS_LABELS,
  TV_MODE_LABELS,
  VOTE_CHOICE_LABELS,
  VOTING_RESULT_LABELS,
  VOTING_STATUS_LABELS,
  type PublicTvSnapshot,
} from "@/lib/plenary/types";
import { labelPtBr } from "@/lib/labels";
import { QrSvgDisplay } from "./QrSvgDisplay";
import { usePlenaryStream } from "./usePlenaryStream";

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^Ver\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PainelTvView({
  initialSnapshot,
}: {
  initialSnapshot: PublicTvSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<PublicTvSnapshot>(initialSnapshot);
  const [snapshotReceivedAtMs, setSnapshotReceivedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const warned30KeyRef = useRef<string | null>(null);
  const warnedZeroKeyRef = useRef<string | null>(null);

  const { connectionState } = usePlenaryStream({
    sessionId: initialSnapshot.session?.id,
    onSnapshot: (next) => {
      const now = Date.now();
      setSnapshot(next);
      setSnapshotReceivedAtMs(now);
      setNowMs(now);
    },
  });

  // Tick local de 1s para cronômetro da tribuna e contagem regressiva do QR
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const ensureAudioContext = useCallback(() => {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const playTone = useCallback(
    (kind: "warning30" | "overtime") => {
      const ctx = ensureAudioContext();
      if (!ctx) return;

      const triggerBeep = (freq: number, startOffsetSec: number, durationSec: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffsetSec);
        gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffsetSec);
        gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + startOffsetSec + 0.02);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          ctx.currentTime + startOffsetSec + durationSec
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffsetSec);
        osc.stop(ctx.currentTime + startOffsetSec + durationSec + 0.02);
      };

      if (kind === "warning30") {
        triggerBeep(880, 0, 0.24);
      } else {
        triggerBeep(660, 0, 0.28);
        triggerBeep(520, 0.34, 0.42);
      }
    },
    [ensureAudioContext]
  );

  const handleToggleSound = () => {
    if (!soundEnabled) {
      ensureAudioContext();
      setSoundEnabled(true);
    } else {
      setSoundEnabled(false);
    }
  };

  const session = snapshot.session;
  const activeItem = snapshot.activeAgendaItem;
  const quorum = snapshot.quorum;

  // Calcula segundos restantes e decorridos ao vivo da tribuna (sem dupla subtração ou skew de relógio)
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
  const isTribuneRunningNow = Boolean(tribune?.running) && tribuneSecondsLeft > 0;
  const isLast30 = hasActiveSpeaker && !isTribuneOvertime && tribuneSecondsLeft <= 30;
  const isLast60 =
    hasActiveSpeaker && !isTribuneOvertime && tribuneSecondsLeft > 30 && tribuneSecondsLeft <= 60;

  // Chave única por fala + prorrogação para disparar alerta sonoro apenas uma vez por limiar
  const speechAlertKey = tribune?.speakerId
    ? `${tribune.activeSpeechLogId ?? tribune.speakerId}:${tribuneAllocatedSeconds}`
    : null;

  useEffect(() => {
    if (!soundEnabled || !speechAlertKey || !hasActiveSpeaker) return;

    if (isTribuneOvertime) {
      if (warnedZeroKeyRef.current !== speechAlertKey) {
        warnedZeroKeyRef.current = speechAlertKey;
        playTone("overtime");
      }
      return;
    }

    if (isTribuneRunningNow && tribuneSecondsLeft <= 30 && tribuneSecondsLeft > 0) {
      if (warned30KeyRef.current !== speechAlertKey) {
        warned30KeyRef.current = speechAlertKey;
        playTone("warning30");
      }
    }
  }, [
    soundEnabled,
    speechAlertKey,
    hasActiveSpeaker,
    isTribuneOvertime,
    isTribuneRunningNow,
    tribuneSecondsLeft,
    playTone,
  ]);

  // Porcentagem restante para barra de progresso colorida
  const remainingPct =
    tribuneAllocatedSeconds > 0
      ? Math.max(0, Math.min(100, (tribuneSecondsLeft / tribuneAllocatedSeconds) * 100))
      : 0;

  // Segundos restantes do QR Code atual
  let qrSecondsLeft = 0;
  if (session?.attendanceOpen && session.currentQrExpiresAt) {
    qrSecondsLeft = Math.max(
      0,
      Math.ceil((new Date(session.currentQrExpiresAt).getTime() - nowMs) / 1000)
    );
  }

  // Barra proporcional de votos (SIM vs NÃO vs ABSTENÇÃO)
  const totalCastVotes = activeItem
    ? activeItem.yesCount + activeItem.noCount + activeItem.abstainCount
    : 0;
  const yesPct = totalCastVotes > 0 && activeItem ? (activeItem.yesCount / totalCastVotes) * 100 : 0;
  const noPct = totalCastVotes > 0 && activeItem ? (activeItem.noCount / totalCastVotes) * 100 : 0;
  const abstainPct =
    totalCastVotes > 0 && activeItem ? (activeItem.abstainCount / totalCastVotes) * 100 : 0;

  const isSpeakerSpotlightExpanded =
    hasActiveSpeaker &&
    (session?.tvMode === "DISCUSSION" || activeItem?.votingStatus !== "VOTING_OPEN");

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-[#06101f] via-[#0a1b33] to-slate-950 p-4 text-slate-50 shadow-2xl sm:p-6">
      {/* Faixa Superior Broadcast: Identificação + Fase + Quórum + Som + SSE */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex min-w-0 items-center gap-3.5">
          {snapshot.chamber.logoUrl?.trim() ? (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/20 bg-white p-1.5 shadow-sm sm:h-16 sm:w-16">
              <Image
                src={snapshot.chamber.logoUrl.trim()}
                alt={`Brasão oficial de ${snapshot.chamber.name}`}
                width={64}
                height={64}
                unoptimized
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-sky-200 sm:h-16 sm:w-16"
            >
              <Building2 className="h-7 w-7" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-sky-200">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                Painel Eletrônico do Plenário
              </span>
              {session && (
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                  {SESSION_STATUS_LABELS[session.status]} • {SESSION_PHASE_LABELS[session.currentPhase]}
                </span>
              )}
              {session && (
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                  Tela: {TV_MODE_LABELS[session.tvMode]}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-xl font-extrabold tracking-tight text-white sm:text-2xl lg:text-3xl">
              {snapshot.chamber.name}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-300 sm:text-sm">
              {session ? session.title : "Nenhuma sessão legislativa ativa no momento"}
            </p>
          </div>
        </div>

        {/* Status de Conexão + Alerta Sonoro + Quórum Resumido */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
              soundEnabled
                ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
                : "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
            title="Ativar ou silenciar alertas sonoros da tribuna (30s e tempo esgotado)"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Alerta Sonoro Ativo
              </>
            ) : (
              <>
                <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Ativar Som da Tribuna
              </>
            )}
          </button>

          <div className="rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-right backdrop-blur-sm">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Quórum em Plenário
            </p>
            <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
              {quorum.presentCount}
              <span className="text-lg font-semibold text-slate-400">
                /{quorum.totalCouncilors}
              </span>
            </p>
            <div className="mt-1.5 flex justify-end gap-1.5 text-[10px] tabular-nums">
              <span
                className={
                  quorum.hasOpeningQuorum
                    ? "rounded-full bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-200 ring-1 ring-emerald-400/30"
                    : "rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-slate-400"
                }
              >
                Abertura ≥{quorum.openingQuorumMin}
              </span>
              <span
                className={
                  quorum.hasDeliberationQuorum
                    ? "rounded-full bg-sky-500/20 px-2 py-0.5 font-bold text-sky-200 ring-1 ring-sky-400/30"
                    : "rounded-full bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-200 ring-1 ring-amber-400/30"
                }
              >
                Deliberação ≥{quorum.deliberationQuorumMin}
              </span>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold tracking-wide ${
              connectionState === "connected"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                : "border-amber-500/40 bg-amber-500/15 text-amber-200"
            }`}
          >
            {connectionState === "connected" ? (
              <>
                <span
                  className="h-2 w-2 animate-pulse rounded-full bg-emerald-400"
                  aria-hidden="true"
                />
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                AO VIVO (SSE)
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4" aria-hidden="true" />
                {connectionState === "offline" ? "OFFLINE" : "RECONECTANDO..."}
              </>
            )}
          </div>
        </div>
      </header>

      {/* DESTAQUE GIGANTE DO ORADOR NA TRIBUNA (Legível do Fundo do Plenário) */}
      {hasActiveSpeaker && tribune && (
        <section
          aria-label="Orador em destaque na tribuna"
          className={`mt-5 rounded-3xl border-2 p-5 shadow-2xl transition-all sm:p-6 ${
            isTribuneOvertime
              ? "border-red-400 bg-gradient-to-r from-red-950/95 via-red-900/90 to-slate-950"
              : isLast30
                ? "border-red-500/80 bg-gradient-to-r from-red-950/75 via-slate-900/95 to-slate-950"
                : isLast60
                  ? "border-amber-400/80 bg-gradient-to-r from-amber-950/65 via-slate-900/95 to-slate-950"
                  : "border-emerald-400/70 bg-gradient-to-r from-emerald-950/70 via-[#0b2340] to-slate-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              {tribune.speakerPhotoUrl?.trim() ? (
                <Image
                  src={tribune.speakerPhotoUrl.trim()}
                  alt={`Foto de ${tribune.speakerName ?? "orador"}`}
                  width={80}
                  height={80}
                  unoptimized
                  className="h-16 w-16 shrink-0 rounded-full border-2 border-white/35 object-cover shadow-lg sm:h-20 sm:w-20"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-white/25 bg-white/10 text-xl font-black text-white sm:h-20 sm:w-20"
                >
                  {getInitials(tribune.speakerName ?? "Orador")}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-black uppercase tracking-widest ${
                      isTribuneOvertime
                        ? "animate-pulse bg-red-500 text-white"
                        : isTribuneRunningNow
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-amber-400 text-slate-950"
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isTribuneOvertime
                          ? "bg-white"
                          : isTribuneRunningNow
                            ? "animate-ping bg-slate-950"
                            : "bg-slate-950"
                      }`}
                      aria-hidden="true"
                    />
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    {isTribuneOvertime
                      ? "TEMPO ESGOTADO"
                      : isTribuneRunningNow
                        ? "NO MICROFONE AGORA"
                        : "TRIBUNA PAUSADA"}
                  </span>

                  {tribune.speakerParty && (
                    <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
                      {tribune.speakerParty}
                    </span>
                  )}

                  {tribune.leaderBonusApplied && (
                    <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-xs font-extrabold text-amber-200">
                      Líder +1/3
                    </span>
                  )}

                  {tribune.extraSeconds > 0 && (
                    <span className="rounded-full border border-sky-400/50 bg-sky-500/20 px-3 py-1 text-xs font-extrabold text-sky-100 tabular-nums">
                      Prorrogação +{formatMmSs(tribune.extraSeconds)}
                    </span>
                  )}
                </div>

                <h2
                  className={`truncate font-black tracking-tight text-white ${
                    isSpeakerSpotlightExpanded
                      ? "text-3xl sm:text-4xl lg:text-5xl"
                      : "text-2xl sm:text-3xl"
                  }`}
                >
                  {tribune.speakerName}
                </h2>

                <p className="text-sm font-semibold text-slate-200 sm:text-base">
                  {tribune.speechType ?? "Pronunciamento na Tribuna"}
                </p>
              </div>
            </div>

            {/* Cronômetro Gigante MM:SS */}
            <div className="shrink-0 text-right">
              <p className="text-[11px] font-bold uppercase tracking-widest text-slate-300">
                {isTribuneOvertime
                  ? "Tempo Encerrado"
                  : isLast30
                    ? "Últimos 30 Segundos"
                    : isLast60
                      ? "Último Minuto"
                      : "Tempo Restante"}
              </p>
              <p
                className={`font-mono font-black leading-none tracking-tight tabular-nums ${
                  isSpeakerSpotlightExpanded
                    ? "text-6xl sm:text-7xl lg:text-8xl"
                    : "text-5xl sm:text-6xl"
                } ${
                  isTribuneOvertime
                    ? "animate-pulse text-red-400"
                    : isLast30
                      ? "animate-pulse text-red-400"
                      : isLast60
                        ? "text-amber-300"
                        : "text-emerald-400"
                }`}
              >
                {formatMmSs(tribuneSecondsLeft)}
              </p>
              <p className="mt-1.5 text-xs font-semibold text-slate-300 tabular-nums">
                Decorrido <strong className="text-white">{formatMmSs(tribuneUsedLive)}</strong> de{" "}
                <strong className="text-white">{formatMmSs(tribuneAllocatedSeconds)}</strong>
              </p>
            </div>
          </div>

          {/* Barra de Progresso Colorida */}
          <div className="mt-4 space-y-2">
            <div
              className="h-4 w-full overflow-hidden rounded-full bg-slate-900/90 ring-1 ring-white/15"
              role="progressbar"
              aria-label="Tempo restante de fala na tribuna"
              aria-valuenow={tribuneSecondsLeft}
              aria-valuemin={0}
              aria-valuemax={Math.max(1, tribuneAllocatedSeconds)}
            >
              <div
                className={`h-full transition-all duration-500 ${
                  isTribuneOvertime
                    ? "w-full animate-pulse bg-red-600"
                    : isLast30
                      ? "animate-pulse bg-red-500"
                      : isLast60
                        ? "bg-amber-400"
                        : "bg-emerald-500"
                }`}
                style={{ width: isTribuneOvertime ? "100%" : `${remainingPct}%` }}
              />
            </div>

            {isTribuneOvertime && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-red-300 bg-red-600 px-4 py-3 text-center text-white shadow-lg"
              >
                <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
                <p className="text-base font-black uppercase tracking-widest sm:text-xl">
                  TEMPO ESGOTADO — {tribune.speakerName} — AGUARDANDO MESA DIRETORA
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Corpo Principal 16:9 (Grid 12 Colunas) */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        {/* Coluna Esquerda (7 cols): Matéria em Pauta + Placar Gigante + Painel Nominal com Tempo de Fala */}
        <div className="space-y-5 lg:col-span-7">
          <section
            aria-label="Matéria em pauta"
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
          >
            {activeItem ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-2.5 py-1 text-xs font-extrabold text-sky-100 ring-1 ring-sky-400/30">
                      <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeItem.proposition.protocolNumber}
                    </span>
                    <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-200">
                      {activeItem.turnNumber}º Turno • {QUORUM_TYPE_LABELS[activeItem.quorumType]}
                    </span>
                    <span
                      className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                        activeItem.votingStatus === "VOTING_OPEN"
                          ? "bg-emerald-600 text-white shadow-glow-emerald"
                          : activeItem.votingStatus === "PROCLAIMED"
                            ? "bg-sky-600 text-white"
                            : "bg-slate-700 text-slate-100"
                      }`}
                    >
                      {VOTING_STATUS_LABELS[activeItem.votingStatus]}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
                      activeItem.presidentCanVoteNow
                        ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/30"
                        : "bg-white/5 text-slate-300 ring-1 ring-white/10"
                    }`}
                  >
                    <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                    {activeItem.presidentCanVoteNow
                      ? activeItem.isTieBreakPending
                        ? "Art. 33: Voto de Minerva Pendente"
                        : "Art. 33: Presidente Vota Nesta Matéria"
                      : "Art. 33: Presidente Vota Só no Desempate"}
                  </span>
                </div>

                <p className="mt-3.5 text-lg font-bold leading-snug tracking-tight text-white sm:text-xl">
                  {activeItem.proposition.summary}
                </p>

                {activeItem.amendment && (
                  <div className="mt-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                    <strong>
                      Emenda nº {activeItem.amendment.number} ({labelPtBr(activeItem.amendment.type)}):
                    </strong>{" "}
                    {activeItem.amendment.summary}
                  </div>
                )}

                {activeItem.result === "TIED" && activeItem.votingStatus === "VOTING_CLOSED" && (
                  <div
                    role="status"
                    className="mt-3.5 rounded-2xl border-2 border-amber-400 bg-amber-950/80 px-4 py-3 text-center"
                  >
                    <p className="text-sm font-black uppercase tracking-wider text-amber-200 sm:text-base tabular-nums">
                      EMPATE ({activeItem.yesCount} x {activeItem.noCount}) — AGUARDANDO VOTO DE MINERVA DO PRESIDENTE (ART. 33)
                    </p>
                  </div>
                )}

                {activeItem.result && activeItem.result !== "TIED" && (
                  <div
                    role="status"
                    className={`mt-3.5 rounded-2xl border-2 px-4 py-3 text-center ${
                      activeItem.result === "APPROVED"
                        ? "border-emerald-400 bg-emerald-950/80 text-emerald-100"
                        : "border-red-400 bg-red-950/80 text-red-100"
                    }`}
                  >
                    <p className="text-base font-black uppercase tracking-wider sm:text-xl">
                      RESULTADO: {VOTING_RESULT_LABELS[activeItem.result]}
                      {activeItem.votingStatus === "PROCLAIMED" ? " (PROCLAMADO)" : ""}
                    </p>
                  </div>
                )}

                <div className="mt-4 space-y-1.5">
                  <div
                    className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/10"
                    role="img"
                    aria-label={`Distribuição de votos: ${activeItem.yesCount} SIM, ${activeItem.noCount} NÃO, ${activeItem.abstainCount} Abstenções`}
                  >
                    {yesPct > 0 && (
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${yesPct}%` }}
                      />
                    )}
                    {noPct > 0 && (
                      <div
                        className="h-full bg-red-500 transition-all duration-300"
                        style={{ width: `${noPct}%` }}
                      />
                    )}
                    {abstainPct > 0 && (
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${abstainPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex justify-between text-[11px] font-semibold text-slate-400 tabular-nums">
                    <span>Votos computados: {totalCastVotes}</span>
                    <span>
                      SIM {Math.round(yesPct)}% • NÃO {Math.round(noPct)}% • ABST.{" "}
                      {Math.round(abstainPct)}%
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-5 gap-2 text-center">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/70 p-2.5 sm:p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 sm:text-xs">
                      SIM
                    </p>
                    <p className="mt-0.5 text-2xl font-black text-white tabular-nums sm:text-4xl">
                      {activeItem.yesCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-red-500/40 bg-red-950/70 p-2.5 sm:p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-red-300 sm:text-xs">
                      NÃO
                    </p>
                    <p className="mt-0.5 text-2xl font-black text-white tabular-nums sm:text-4xl">
                      {activeItem.noCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/70 p-2.5 sm:p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300 sm:text-xs">
                      ABST.
                    </p>
                    <p className="mt-0.5 text-2xl font-black text-white tabular-nums sm:text-4xl">
                      {activeItem.abstainCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-purple-500/40 bg-purple-950/70 p-2.5 sm:p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300 sm:text-xs">
                      IMPED.
                    </p>
                    <p className="mt-0.5 text-2xl font-black text-white tabular-nums sm:text-4xl">
                      {activeItem.impededCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-slate-900/90 p-2.5 sm:p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300 sm:text-xs">
                      AUSENTE
                    </p>
                    <p className="mt-0.5 text-2xl font-black text-white tabular-nums sm:text-4xl">
                      {activeItem.absentCount}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-slate-400">
                <p className="text-base font-semibold">
                  Nenhuma matéria selecionada na Ordem do Dia.
                </p>
              </div>
            )}
          </section>

          {/* Painel Nominal dos Vereadores com Destaque de Orador & Tempo Acumulado */}
          <section
            aria-label="Painel nominal dos vereadores"
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
          >
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-slate-200 sm:text-sm">
                <Users className="h-4 w-4 text-sky-400" aria-hidden="true" />
                Painel Nominal ({snapshot.councilors.length} Parlamentares)
              </h2>
              <span className="text-xs font-medium text-slate-300 tabular-nums">
                Presentes: <strong className="text-white">{quorum.presentCount}</strong> • Impedidos:{" "}
                <strong className="text-white">{quorum.impededCount}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {snapshot.councilors.map((c) => {
                const liveCouncilorSpeechSeconds = c.isSpeakingNow
                  ? c.totalSpeechSeconds + elapsedSinceSnapshot
                  : c.totalSpeechSeconds;

                const voteBadge = c.vote
                  ? c.vote === "YES"
                    ? "bg-emerald-500 text-slate-950"
                    : c.vote === "NO"
                      ? "bg-red-500 text-white"
                      : c.vote === "ABSTAIN"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-purple-500 text-white"
                  : c.attendanceStatus === "IMPEDED"
                    ? "bg-purple-600 text-white"
                    : c.attendanceStatus === "PRESENT"
                      ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/30"
                      : "bg-slate-800 text-slate-400";

                const cardBorder = c.isSpeakingNow
                  ? isTribuneOvertime
                    ? "border-2 border-red-400 bg-red-950/50 ring-2 ring-red-400/30"
                    : isLast60
                      ? "border-2 border-amber-400 bg-amber-950/40 ring-2 ring-amber-400/30"
                      : "border-2 border-emerald-400 bg-emerald-950/45 ring-2 ring-emerald-400/30"
                  : c.vote
                    ? c.vote === "YES"
                      ? "border-emerald-500/40 bg-emerald-950/30"
                      : c.vote === "NO"
                        ? "border-red-500/40 bg-red-950/30"
                        : c.vote === "ABSTAIN"
                          ? "border-amber-500/40 bg-amber-950/30"
                          : "border-purple-500/40 bg-purple-950/30"
                    : c.attendanceStatus === "PRESENT"
                      ? "border-sky-500/25 bg-slate-950/80"
                      : "border-white/10 bg-slate-950/60";

                const voteText = c.vote
                  ? VOTE_CHOICE_LABELS[c.vote]
                  : c.attendanceStatus === "IMPEDED"
                    ? "IMPEDIDO"
                    : c.attendanceStatus === "PRESENT"
                      ? "PRESENTE"
                      : ATTENDANCE_STATUS_LABELS[c.attendanceStatus].toUpperCase();

                return (
                  <div
                    key={c.councilorId}
                    className={`flex flex-col justify-between gap-2 rounded-xl border px-3 py-2.5 transition-all ${cardBorder}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {c.photoUrl?.trim() ? (
                          <Image
                            src={c.photoUrl.trim()}
                            alt={`Foto de ${c.parliamentaryName}`}
                            width={36}
                            height={36}
                            unoptimized
                            className="h-9 w-9 shrink-0 rounded-full border border-white/20 object-cover"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[11px] font-extrabold text-slate-200"
                          >
                            {getInitials(c.parliamentaryName)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">
                            {c.parliamentaryName}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {c.party}
                            {c.boardRole === "PRESIDENT" ? " • Pres." : ""}
                            {c.isPartyLeader ? " • Líder" : ""}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-black tracking-wide ${voteBadge}`}
                      >
                        {voteText}
                      </span>
                    </div>

                    {(c.isSpeakingNow || c.isInSpeechQueue || liveCouncilorSpeechSeconds > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-1.5 text-[10px]">
                        <div className="flex items-center gap-1">
                          {c.isSpeakingNow ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400 px-2 py-0.5 font-black uppercase tracking-wider text-slate-950">
                              <Mic className="h-2.5 w-2.5" aria-hidden="true" />
                              FALANDO
                            </span>
                          ) : c.isInSpeechQueue ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-bold uppercase text-amber-200 ring-1 ring-amber-400/40">
                              NA FILA
                            </span>
                          ) : (
                            <span className="text-slate-400">Tribuna</span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-200 tabular-nums">
                          <Mic className="h-3 w-3 text-amber-300" aria-hidden="true" />
                          {formatMmSs(liveCouncilorSpeechSeconds)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Coluna Direita (5 cols): Tribuna / Fila de Oradores & Histórico + QR Code + Pauta */}
        <div className="space-y-5 lg:col-span-5">
          {/* Bloco Fila de Oradores & Falas da Sessão */}
          <section
            aria-label="Fila de oradores e falas da sessão"
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-slate-200 sm:text-sm">
                <ListOrdered className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Fila de Oradores &amp; Falas da Sessão
              </h2>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-slate-200 tabular-nums">
                {snapshot.speechQueue.length} na fila
              </span>
            </div>

            {!hasActiveSpeaker && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/80 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-200">
                    Tribuna Livre / Aguardando Orador
                  </p>
                  <p className="text-xs text-slate-400">Sem pronunciamento em andamento</p>
                </div>
                <span className="font-mono text-2xl font-black text-slate-400 tabular-nums">
                  00:00
                </span>
              </div>
            )}

            {/* Próximos Inscritos */}
            <div className="mt-3.5">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Próximos na Fila ({snapshot.speechQueue.length})
              </p>
              {snapshot.speechQueue.length > 0 ? (
                <ol className="space-y-1.5">
                  {snapshot.speechQueue.slice(0, 5).map((q, idx) => (
                    <li
                      key={q.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">
                          <span className="mr-1.5 font-mono text-amber-300">{idx + 1}º</span>
                          {q.parliamentaryName} ({q.party})
                        </p>
                        <p className="truncate text-[11px] text-slate-300">{q.speechType}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-100">
                        {labelPtBr(q.status)}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-xl border border-white/5 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
                  Nenhum vereador aguardando na fila de oradores.
                </p>
              )}
            </div>

            {/* Histórico Recente de Falas da Sessão */}
            <div className="mt-4">
              <p className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-sky-300">
                <span>Falas Registradas na Sessão</span>
                <span className="tabular-nums text-slate-400">
                  {snapshot.speechHistory.length} concluída(s)
                </span>
              </p>
              {snapshot.speechHistory.length > 0 ? (
                <div className="space-y-1.5">
                  {snapshot.speechHistory.slice(0, 5).map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {h.parliamentaryName}{" "}
                          <span className="text-slate-400">({h.party})</span>
                        </p>
                        <p className="truncate text-[11px] text-slate-400">{h.speechType}</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-mono text-xs font-extrabold text-emerald-300 tabular-nums">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatMmSs(h.usedSeconds)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-white/5 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400">
                  Nenhuma fala encerrada ainda nesta sessão.
                </p>
              )}
            </div>
          </section>

          {/* QR Code Rotativo de Presença */}
          <section
            aria-label="QR Code de Presença"
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-slate-200 sm:text-sm">
                <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Check-in Antifraude (GPS + Wi-Fi + QR)
              </h2>
              {session?.attendanceOpen && (
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/30 tabular-nums">
                  Renova em {qrSecondsLeft}s
                </span>
              )}
            </div>

            {session?.attendanceOpen && session.currentQrToken ? (
              <div className="mt-3.5 flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 text-slate-900 shadow-elevated ring-4 ring-emerald-500/20">
                <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-1.5">
                  <QrSvgDisplay
                    value={session.currentQrToken}
                    size={164}
                    title={`QR Code de Presença — Código ${session.currentQrShortCode ?? ""}`}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                    Código Alfanumérico
                  </p>
                  <p className="break-all font-mono text-2xl font-black tracking-widest text-civic-950 tabular-nums">
                    {session.currentQrShortCode}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Aponte a câmera do App do Vereador ou digite o código acima conectado ao Wi-Fi
                    do Plenário.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-3.5 rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-5 text-center text-xs text-slate-400">
                Lista de presença fechada pela Mesa Diretora.
              </div>
            )}
          </section>

          {/* Resumo da Pauta da Sessão */}
          <section
            aria-label="Resumo da pauta"
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
          >
            <h2 className="mb-2.5 text-xs font-extrabold uppercase tracking-widest text-slate-300">
              Pauta da Sessão ({snapshot.agendaSummary.length} itens)
            </h2>
            <div className="space-y-2">
              {snapshot.agendaSummary.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs ${
                    activeItem?.id === item.id
                      ? "border border-sky-400/60 bg-sky-500/15 text-white"
                      : "border border-white/5 bg-slate-950/80 text-slate-300"
                  }`}
                >
                  <span className="truncate font-semibold">
                    {item.orderIndex}. {item.protocolNumber} — {item.summary}
                  </span>
                  <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold">
                    {item.result
                      ? VOTING_RESULT_LABELS[item.result]
                      : VOTING_STATUS_LABELS[item.votingStatus]}
                  </span>
                </div>
              ))}
              {snapshot.agendaSummary.length === 0 && (
                <p className="text-xs text-slate-400">Nenhum item na pauta desta sessão.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

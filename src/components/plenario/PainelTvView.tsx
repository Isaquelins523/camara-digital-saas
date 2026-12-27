"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Gavel,
  QrCode,
  Radio,
  Scale,
  Users,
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

export function PainelTvView({
  initialSnapshot,
}: {
  initialSnapshot: PublicTvSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<PublicTvSnapshot>(initialSnapshot);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const { connectionState } = usePlenaryStream({
    sessionId: initialSnapshot.session?.id,
    onSnapshot: (next) => {
      setSnapshot(next);
      setNowMs(Date.now());
    },
  });

  // Tick local de 1s para cronômetro da tribuna e contagem regressiva do QR
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const session = snapshot.session;
  const activeItem = snapshot.activeAgendaItem;
  const quorum = snapshot.quorum;

  // Calcula segundos restantes ao vivo da tribuna
  const tribune = session?.tribune;
  let tribuneSecondsLeft = tribune?.remainingSeconds ?? 0;
  if (tribune?.running && tribune.startedAt) {
    const elapsed = Math.max(
      0,
      Math.floor((nowMs - new Date(tribune.startedAt).getTime()) / 1000)
    );
    tribuneSecondsLeft = Math.max(0, tribune.remainingSeconds - elapsed);
  }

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

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-[#06101f] via-[#0a1b33] to-slate-950 p-4 text-slate-50 shadow-2xl sm:p-6">
      {/* Faixa Superior Broadcast: Identificação + Fase + Quórum + SSE */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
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

        {/* Status de Conexão + Quórum Resumido */}
        <div className="flex flex-wrap items-center gap-3">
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
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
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

      {/* Corpo Principal 16:9 (Grid 12 Colunas) */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        {/* Coluna Esquerda (7 cols): Matéria em Pauta + Barra Visual + Placar Gigante + Painel Nominal */}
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

                  {/* Indicador Regimental Art. 33 (Voto do Presidente) */}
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

                {/* Banner de Empate — Aguardando Voto de Minerva */}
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

                {/* Banner de Resultado Proclamado */}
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

                {/* Barra Visual de Proporção dos Votos (SIM vs NÃO vs ABSTENÇÃO) */}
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

                {/* Placar Gigante ao Vivo */}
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

          {/* Painel Nominal dos Vereadores */}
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

                const cardBorder = c.vote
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
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${cardBorder}`}
                  >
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
                    <span
                      className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-black tracking-wide ${voteBadge}`}
                    >
                      {voteText}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Coluna Direita (5 cols): Cronômetro da Tribuna + QR Code Alto Contraste + Pauta */}
        <div className="space-y-5 lg:col-span-5">
          {/* Cronômetro Oficial da Tribuna */}
          <section
            aria-label="Cronômetro da Tribuna"
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-slate-200 sm:text-sm">
                <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Cronômetro da Tribuna (Art. 156)
              </h2>
              {tribune?.leaderBonusApplied && (
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/30">
                  Líder +1/3
                </span>
              )}
            </div>

            <div className="mt-3.5 flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-950/90 px-4 py-4">
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-white">
                  {tribune?.speakerName ?? "Tribuna Livre / Aguardando Orador"}
                </p>
                <p className="truncate text-xs text-slate-400">
                  {tribune?.speechType ?? "Sem fala em andamento"}
                  {tribune?.speakerParty ? ` • ${tribune.speakerParty}` : ""}
                </p>
              </div>
              <p
                className={`font-mono text-4xl font-black tracking-tight tabular-nums sm:text-5xl ${
                  tribune?.running && tribuneSecondsLeft <= 30
                    ? "text-red-400"
                    : tribune?.running
                      ? "text-emerald-400"
                      : "text-slate-100"
                }`}
              >
                {formatMmSs(tribuneSecondsLeft)}
              </p>
            </div>
          </section>

          {/* QR Code Rotativo de Presença (Altíssimo Contraste para Leitura Instantânea) */}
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
                    size={172}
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
              <div className="mt-3.5 rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-6 text-center text-xs text-slate-400">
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

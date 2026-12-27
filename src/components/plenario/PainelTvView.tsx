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

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-50 shadow-2xl sm:p-5">
      {/* Faixa Superior Institucional + Sessão + Conexão */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-civic-800 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-sky-200">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Painel Eletrônico do Plenário
            </span>
            {session && (
              <span className="rounded-full bg-emerald-900/80 px-3 py-0.5 text-xs font-bold text-emerald-200">
                {SESSION_STATUS_LABELS[session.status]} • {SESSION_PHASE_LABELS[session.currentPhase]}
              </span>
            )}
            {session && (
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                Tela: {TV_MODE_LABELS[session.tvMode]}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            {snapshot.chamber.name}
          </h1>
          <p className="text-xs font-medium text-slate-300 sm:text-sm">
            {session ? session.title : "Nenhuma sessão legislativa ativa no momento"}
          </p>
        </div>

        {/* Status de Conexão + Quórum Resumido */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-right">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Quórum em Plenário
            </p>
            <p className="text-2xl font-black text-white">
              {quorum.presentCount}
              <span className="text-base font-semibold text-slate-400">
                /{quorum.totalCouncilors}
              </span>
            </p>
            <div className="mt-0.5 flex justify-end gap-1.5 text-[11px]">
              <span
                className={
                  quorum.hasOpeningQuorum
                    ? "rounded bg-emerald-900/80 px-1.5 py-0.5 font-bold text-emerald-200"
                    : "rounded bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-400"
                }
              >
                Abertura ≥{quorum.openingQuorumMin}
              </span>
              <span
                className={
                  quorum.hasDeliberationQuorum
                    ? "rounded bg-sky-900/80 px-1.5 py-0.5 font-bold text-sky-200"
                    : "rounded bg-amber-950 px-1.5 py-0.5 font-semibold text-amber-300"
                }
              >
                Deliberação ≥{quorum.deliberationQuorumMin}
              </span>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold ${
              connectionState === "connected"
                ? "border-emerald-700 bg-emerald-950/70 text-emerald-300"
                : "border-amber-700 bg-amber-950/70 text-amber-200"
            }`}
          >
            {connectionState === "connected" ? (
              <>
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
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* Coluna Esquerda (7 cols): Matéria em Pauta + Placar de Votos + Voto de Minerva */}
        <div className="space-y-4 lg:col-span-7">
          {/* Card Matéria Ativa */}
          <section
            aria-label="Matéria em pauta"
            className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
          >
            {activeItem ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-sky-900 px-2.5 py-1 text-xs font-extrabold text-sky-100">
                      <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeItem.proposition.protocolNumber}
                    </span>
                    <span className="rounded bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200">
                      {activeItem.turnNumber}º Turno • {QUORUM_TYPE_LABELS[activeItem.quorumType]}
                    </span>
                    <span
                      className={`rounded px-2.5 py-1 text-xs font-extrabold ${
                        activeItem.votingStatus === "VOTING_OPEN"
                          ? "bg-emerald-600 text-white"
                          : activeItem.votingStatus === "PROCLAIMED"
                            ? "bg-sky-700 text-white"
                            : "bg-slate-700 text-slate-100"
                      }`}
                    >
                      {VOTING_STATUS_LABELS[activeItem.votingStatus]}
                    </span>
                  </div>

                  {/* Indicador Regimental Art. 33 (Voto do Presidente) */}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      activeItem.presidentCanVoteNow
                        ? "bg-amber-900/80 text-amber-200"
                        : "bg-slate-800 text-slate-300"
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

                <p className="mt-3 text-base font-bold leading-snug text-white sm:text-lg">
                  {activeItem.proposition.summary}
                </p>

                {activeItem.amendment && (
                  <div className="mt-2 rounded-lg border border-amber-800/70 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
                    <strong>Emenda nº {activeItem.amendment.number} ({labelPtBr(activeItem.amendment.type)}):</strong>{" "}
                    {activeItem.amendment.summary}
                  </div>
                )}

                {/* Banner de Empate — Aguardando Voto de Minerva */}
                {activeItem.result === "TIED" && activeItem.votingStatus === "VOTING_CLOSED" && (
                  <div
                    role="status"
                    className="mt-3 rounded-xl border-2 border-amber-400 bg-amber-950/80 px-4 py-3 text-center"
                  >
                    <p className="text-sm font-black uppercase tracking-wider text-amber-200 sm:text-base">
                      EMPATE ({activeItem.yesCount} x {activeItem.noCount}) — AGUARDANDO VOTO DE MINERVA DO PRESIDENTE (ART. 33)
                    </p>
                  </div>
                )}

                {/* Banner de Resultado Proclamado */}
                {activeItem.result && activeItem.result !== "TIED" && (
                  <div
                    role="status"
                    className={`mt-3 rounded-xl border-2 px-4 py-2.5 text-center ${
                      activeItem.result === "APPROVED"
                        ? "border-emerald-400 bg-emerald-950/80 text-emerald-200"
                        : "border-red-400 bg-red-950/80 text-red-200"
                    }`}
                  >
                    <p className="text-base font-black uppercase tracking-wider sm:text-lg">
                      RESULTADO: {VOTING_RESULT_LABELS[activeItem.result]}
                      {activeItem.votingStatus === "PROCLAIMED" ? " (PROCLAMADO)" : ""}
                    </p>
                  </div>
                )}

                {/* Totais ao Vivo (SIM / NÃO / ABSTENÇÃO / IMPEDIDO / AUSENTE) */}
                <div className="mt-4 grid grid-cols-5 gap-2 text-center">
                  <div className="rounded-lg border border-emerald-700/70 bg-emerald-950/70 p-2">
                    <p className="text-[11px] font-bold uppercase text-emerald-300">SIM</p>
                    <p className="text-2xl font-black text-white">{activeItem.yesCount}</p>
                  </div>
                  <div className="rounded-lg border border-red-700/70 bg-red-950/70 p-2">
                    <p className="text-[11px] font-bold uppercase text-red-300">NÃO</p>
                    <p className="text-2xl font-black text-white">{activeItem.noCount}</p>
                  </div>
                  <div className="rounded-lg border border-amber-700/70 bg-amber-950/70 p-2">
                    <p className="text-[11px] font-bold uppercase text-amber-300">ABST.</p>
                    <p className="text-2xl font-black text-white">{activeItem.abstainCount}</p>
                  </div>
                  <div className="rounded-lg border border-purple-700/70 bg-purple-950/70 p-2">
                    <p className="text-[11px] font-bold uppercase text-purple-300">IMPED.</p>
                    <p className="text-2xl font-black text-white">{activeItem.impededCount}</p>
                  </div>
                  <div className="rounded-lg border border-slate-700 bg-slate-800/80 p-2">
                    <p className="text-[11px] font-bold uppercase text-slate-300">AUSENTE</p>
                    <p className="text-2xl font-black text-white">{activeItem.absentCount}</p>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-6 text-center text-slate-400">
                <p className="text-base font-semibold">Nenhuma matéria selecionada na Ordem do Dia.</p>
              </div>
            )}
          </section>

          {/* Painel Nominal dos 9 Vereadores */}
          <section
            aria-label="Painel nominal dos vereadores"
            className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-200">
                <Users className="h-4 w-4 text-sky-400" aria-hidden="true" />
                Painel Nominal ({snapshot.councilors.length} Parlamentares)
              </h2>
              <span className="text-xs text-slate-400">
                Presentes: {quorum.presentCount} • Impedidos: {quorum.impededCount}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {snapshot.councilors.map((c) => {
                const voteBadge = c.vote
                  ? c.vote === "YES"
                    ? "bg-emerald-600 text-white"
                    : c.vote === "NO"
                      ? "bg-red-600 text-white"
                      : c.vote === "ABSTAIN"
                        ? "bg-amber-600 text-white"
                        : "bg-purple-700 text-white"
                  : c.attendanceStatus === "IMPEDED"
                    ? "bg-purple-700 text-white"
                    : c.attendanceStatus === "PRESENT"
                      ? "bg-sky-900 text-sky-200"
                      : "bg-slate-800 text-slate-400";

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
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/90 px-3 py-2"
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
                      className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-black tracking-wide ${voteBadge}`}
                    >
                      {voteText}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Coluna Direita (5 cols): Cronômetro Oficial da Tribuna + QR Code Rotativo + Próximos Itens */}
        <div className="space-y-4 lg:col-span-5">
          {/* Cronômetro Oficial da Tribuna */}
          <section
            aria-label="Cronômetro da Tribuna"
            className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-200">
                <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Cronômetro da Tribuna (Art. 156)
              </h2>
              {tribune?.leaderBonusApplied && (
                <span className="rounded-full bg-amber-900 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                  Líder +1/3
                </span>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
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
                className={`font-mono text-4xl font-black tabular-nums ${
                  tribune?.running && tribuneSecondsLeft <= 30
                    ? "text-red-400"
                    : tribune?.running
                      ? "text-emerald-400"
                      : "text-slate-200"
                }`}
              >
                {formatMmSs(tribuneSecondsLeft)}
              </p>
            </div>
          </section>

          {/* QR Code Rotativo de Presença Antifraude */}
          <section
            aria-label="QR Code de Presença"
            className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-200">
                <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Check-in Antifraude (GPS + Wi-Fi + QR)
              </h2>
              {session?.attendanceOpen && (
                <span className="rounded bg-emerald-900 px-2 py-0.5 text-xs font-bold text-emerald-200">
                  Renova em {qrSecondsLeft}s
                </span>
              )}
            </div>

            {session?.attendanceOpen && session.currentQrToken ? (
              <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl bg-white p-3 text-slate-900">
                <div className="shrink-0">
                  <QrSvgDisplay
                    value={session.currentQrToken}
                    size={168}
                    title={`QR Code de Presença — Código ${session.currentQrShortCode ?? ""}`}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Código Alfanumérico
                  </p>
                  <p className="break-all font-mono text-2xl font-black tracking-widest text-civic-950">
                    {session.currentQrShortCode}
                  </p>
                  <p className="text-xs text-slate-600">
                    Escaneie no App do Vereador ou digite o código acima conectado ao Wi-Fi do Plenário.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950 px-4 py-5 text-center text-xs text-slate-400">
                Lista de presença fechada pela Mesa Diretora.
              </div>
            )}
          </section>

          {/* Resumo da Pauta da Sessão */}
          <section
            aria-label="Resumo da pauta"
            className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
          >
            <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
              Pauta da Sessão ({snapshot.agendaSummary.length} itens)
            </h2>
            <div className="space-y-1.5">
              {snapshot.agendaSummary.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs ${
                    activeItem?.id === item.id
                      ? "border border-sky-500 bg-sky-950/60 text-white"
                      : "bg-slate-950 text-slate-300"
                  }`}
                >
                  <span className="truncate font-semibold">
                    {item.orderIndex}. {item.protocolNumber} — {item.summary}
                  </span>
                  <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold">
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

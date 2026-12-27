"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Gavel,
  Hand,
  Keyboard,
  MapPin,
  Mic,
  QrCode,
  Radio,
  Scale,
  ShieldCheck,
  Users,
  Vote,
  WifiOff,
  X,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { QrCameraScanner } from "@/components/pwa/QrCameraScanner";
import { formatDateBR, formatDateTimeBR } from "@/lib/format";
import { labelCommitteeMemberRole, labelPtBr } from "@/lib/labels";
import {
  ATTENDANCE_STATUS_LABELS,
  QUORUM_TYPE_LABELS,
  SESSION_PHASE_LABELS,
  SESSION_STATUS_LABELS,
  VOTE_CHOICE_LABELS,
  VOTING_RESULT_LABELS,
  VOTING_STATUS_LABELS,
  type VereadorSnapshot,
} from "@/lib/plenary/types";
import { usePlenaryStream } from "./usePlenaryStream";

type VereadorTab = "votacao" | "presenca" | "pauta" | "comissoes";

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VereadorPwaView({
  initialSnapshot,
}: {
  initialSnapshot: VereadorSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<VereadorSnapshot>(initialSnapshot);
  const [snapshotReceivedAtMs, setSnapshotReceivedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeTab, setActiveTab] = useState<VereadorTab>("votacao");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "warning" | "info";
    title: string;
    message: string;
  } | null>(null);

  // Check-in 3 camadas (Câmera QR + GPS automático + fallback manual)
  const [latitude, setLatitude] = useState<string>("");
  const [longitude, setLongitude] = useState<string>("");
  const [qrToken, setQrToken] = useState<string>("");
  const [gpsStatus, setGpsStatus] = useState<string>("Aguardando captura GPS");
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [showManualQr, setShowManualQr] = useState<boolean>(false);

  // Votação em 2 toques + retificação Art. 175
  const [pendingChoice, setPendingChoice] = useState<"YES" | "NO" | "ABSTAIN" | null>(null);
  const [isRectifying, setIsRectifying] = useState(false);
  const [expandedPropId, setExpandedPropId] = useState<string | null>(null);

  // Service Worker PWA leve + relógio local da tribuna
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshState = useCallback(async () => {
    const query = snapshot.session?.id
      ? `?sessionId=${encodeURIComponent(snapshot.session.id)}`
      : "";
    const res = await fetch(`/api/plenario/vereador/state${query}`, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as VereadorSnapshot;
      const now = Date.now();
      setSnapshot(next);
      setSnapshotReceivedAtMs(now);
      setNowMs(now);
    }
  }, [snapshot.session?.id]);

  const { connectionState } = usePlenaryStream({
    sessionId: snapshot.session?.id,
    onSnapshot: () => {
      void refreshState();
    },
  });

  const captureGpsAsync = useCallback((): Promise<{ lat: number; lon: number } | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        setGpsStatus("Geolocalização não suportada neste navegador.");
        resolve(null);
        return;
      }
      setGpsStatus("Obtendo coordenadas GPS...");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const latStr = pos.coords.latitude.toFixed(6);
          const lonStr = pos.coords.longitude.toFixed(6);
          setLatitude(latStr);
          setLongitude(lonStr);
          setGpsStatus(`GPS capturado (precisão ~${Math.round(pos.coords.accuracy)}m)`);
          resolve({ lat: Number(latStr), lon: Number(lonStr) });
        },
        (err) => {
          setGpsStatus(`Erro GPS: ${err.message}`);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    });
  }, []);

  const handleCaptureGps = () => {
    void captureGpsAsync();
  };

  const submitCheckinWithPayload = useCallback(
    async (params: { lat: number; lon: number; token: string }) => {
      if (!snapshot.session) return;
      setBusy(true);
      setFeedback(null);
      try {
        const res = await fetch("/api/plenario/vereador/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: snapshot.session.id,
            latitude: params.lat,
            longitude: params.lon,
            qrToken: params.token.trim(),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedback({
            variant: "danger",
            title: "Check-in antifraude recusado",
            message: (json as { error?: string }).error ?? "Verifique GPS, Wi-Fi e código QR.",
          });
        } else {
          setFeedback({
            variant: "success",
            title: "Presença confirmada!",
            message: `Check-in validado nas 3 camadas (distância ${
              (json as { distanceMeters?: number }).distanceMeters ?? 0
            }m).`,
          });
          setQrToken("");
          setCameraOpen(false);
          setShowManualQr(false);
          await refreshState();
        }
      } catch {
        setFeedback({
          variant: "danger",
          title: "Erro de conexão",
          message: "Não foi possível enviar o check-in. Verifique o Wi-Fi do Plenário.",
        });
      } finally {
        setBusy(false);
      }
    },
    [refreshState, snapshot.session]
  );

  const handleOpenQrCamera = () => {
    setFeedback(null);
    setCameraOpen(true);
    if (!latitude || !longitude) {
      void captureGpsAsync();
    }
  };

  const handleQrScanned = async (rawValue: string) => {
    const cleaned = rawValue.trim();
    setQrToken(cleaned);
    setCameraOpen(false);

    let latNum = Number(latitude);
    let lonNum = Number(longitude);
    if (!latitude || !longitude || !Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
      setFeedback({
        variant: "info",
        title: "QR Code lido! Validando GPS...",
        message: "Código capturado pela câmera. Concluindo validação de localização...",
      });
      const coords = await captureGpsAsync();
      if (!coords) {
        setFeedback({
          variant: "warning",
          title: "QR Code lido, mas falta o GPS",
          message:
            "Libere a permissão de localização (GPS) no celular e toque em Confirmar Presença.",
        });
        return;
      }
      latNum = coords.lat;
      lonNum = coords.lon;
    }

    await submitCheckinWithPayload({ lat: latNum, lon: lonNum, token: cleaned });
  };

  const handleSubmitCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot.session) return;
    const latNum = Number(latitude);
    const lonNum = Number(longitude);
    if (!latitude || !longitude || !Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
      setFeedback({
        variant: "warning",
        title: "Coordenadas obrigatórias",
        message: "Capture sua localização GPS antes de confirmar a presença.",
      });
      return;
    }
    if (!qrToken.trim()) {
      setFeedback({
        variant: "warning",
        title: "QR Code obrigatório",
        message: "Leia o QR Code exibido na TV com a câmera do celular.",
      });
      return;
    }

    await submitCheckinWithPayload({ lat: latNum, lon: lonNum, token: qrToken });
  };

  const handleConfirmVote = async () => {
    if (!pendingChoice || !snapshot.activeAgendaItem) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/plenario/vereador/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agendaItemId: snapshot.activeAgendaItem.id,
          vote: pendingChoice,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Voto não registrado",
          message: (json as { error?: string }).error ?? "Operação não permitida.",
        });
      } else {
        setFeedback({
          variant: "success",
          title: isRectifying ? "Voto retificado (Art. 175)!" : "Voto registrado com sucesso!",
          message: `Seu voto (${VOTE_CHOICE_LABELS[pendingChoice]}) foi gravado na Trilha de Auditoria.`,
        });
        setPendingChoice(null);
        setIsRectifying(false);
        await refreshState();
      }
    } catch {
      setFeedback({
        variant: "danger",
        title: "Erro de conexão",
        message: "Oscilação de rede detectada. Tente confirmar novamente.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSpeech = async () => {
    if (!snapshot.session) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/plenario/vereador/speech-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: snapshot.session.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Pedido de palavra não registrado",
          message: (json as { error?: string }).error ?? "Não foi possível entrar na fila.",
        });
      } else {
        setFeedback({
          variant: "success",
          title: "Você entrou na fila de oradores!",
          message: "A Mesa Diretora recebeu sua solicitação de palavra em tempo real.",
        });
        await refreshState();
      }
    } catch {
      setFeedback({
        variant: "danger",
        title: "Erro de conexão",
        message: "Verifique o Wi-Fi do Plenário e tente novamente.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSpeechRequest = async () => {
    if (!snapshot.session) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/plenario/vereador/speech-request?sessionId=${encodeURIComponent(snapshot.session.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Não foi possível sair da fila",
          message: (json as { error?: string }).error ?? "Tente novamente.",
        });
      } else {
        setFeedback({
          variant: "info",
          title: "Inscrição cancelada",
          message: "Você saiu da fila de oradores desta sessão.",
        });
        await refreshState();
      }
    } catch {
      setFeedback({
        variant: "danger",
        title: "Erro de conexão",
        message: "Verifique o Wi-Fi do Plenário e tente novamente.",
      });
    } finally {
      setBusy(false);
    }
  };

  const councilor = snapshot.councilor;
  const session = snapshot.session;
  const activeItem = snapshot.activeAgendaItem;
  const myAttendance = snapshot.myAttendance;

  const tribune = session?.tribune;
  const elapsedSinceSnapshot = tribune?.running
    ? Math.max(0, Math.floor((nowMs - snapshotReceivedAtMs) / 1000))
    : 0;
  const tribuneSecondsLeft = tribune
    ? Math.max(0, tribune.remainingSeconds - elapsedSinceSnapshot)
    : 0;
  const tribuneAllocatedSeconds = tribune?.allocatedSeconds ?? tribune?.durationSeconds ?? 0;
  const hasActiveSpeaker = Boolean(tribune?.speakerId);
  const isMeSpeaking = Boolean(councilor && tribune?.speakerId === councilor.id);
  const isTribuneOvertime =
    hasActiveSpeaker && (Boolean(tribune?.isOvertime) || tribuneSecondsLeft === 0);
  const tribuneRemainingPct =
    tribuneAllocatedSeconds > 0
      ? Math.max(0, Math.min(100, (tribuneSecondsLeft / tribuneAllocatedSeconds) * 100))
      : 0;

  const myQueuePosition = snapshot.mySpeechQueueEntry
    ? snapshot.speechQueue.findIndex((q) => q.id === snapshot.mySpeechQueueEntry?.id) + 1
    : 0;
  const isSessionOpenForSpeech =
    Boolean(session) && session?.status !== "CLOSED" && session?.status !== "SCHEDULED";

  const isPresident = councilor?.boardRole === "PRESIDENT";
  const isPresent = myAttendance?.status === "PRESENT";
  const isImpeded =
    myAttendance?.status === "IMPEDED" || activeItem?.myVote?.vote === "IMPEDED";

  const canVoteNormal =
    Boolean(activeItem) &&
    activeItem?.votingStatus === "VOTING_OPEN" &&
    session?.currentPhase === "ORDEM_DO_DIA" &&
    isPresent &&
    !isImpeded &&
    (!isPresident || activeItem.quorumType !== "SIMPLE_MAJORITY");

  const canVoteTiebreak =
    Boolean(activeItem) &&
    isPresident &&
    isPresent &&
    !isImpeded &&
    activeItem?.votingStatus === "VOTING_CLOSED" &&
    activeItem?.result === "TIED" &&
    !activeItem?.presidentVoted;

  const showVotingPad =
    (canVoteNormal && (!activeItem?.myVote || isRectifying)) || canVoteTiebreak;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {/* Banner Offline / Reconexão Automática */}
      {connectionState !== "connected" && (
        <AlertBanner
          variant={connectionState === "offline" ? "danger" : "warning"}
          title={
            connectionState === "offline"
              ? "Sem conexão com a rede"
              : "Reconectando ao Plenário em tempo real..."
          }
        >
          {connectionState === "offline"
            ? "Se o Wi-Fi do Plenário oscilar, reconecte-se ou solicite registro em contingência à Mesa Diretora."
            : "Aguarde alguns segundos para sincronização automática via SSE."}
        </AlertBanner>
      )}

      {/* Identificação do Parlamentar & Sessão — Cabeçalho Estilo App Nativo */}
      <div className="bg-civic-hero relative overflow-hidden rounded-2xl border border-civic-800 p-4 text-white shadow-elevated sm:p-5">
        <div
          className="bg-civic-grid pointer-events-none absolute inset-0 opacity-50"
          aria-hidden="true"
        />
        <div className="relative space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold uppercase tracking-wider text-sky-200">
                {snapshot.chamber.name}
              </p>
              <h1 className="mt-0.5 truncate text-xl font-extrabold tracking-tight text-white">
                {councilor ? councilor.parliamentaryName : "App do Vereador"}
              </h1>
              {councilor && (
                <p className="mt-0.5 text-xs font-medium text-slate-200">
                  {councilor.party}
                  {isPresident ? " • Presidente da Câmara" : ""}
                  {councilor.isPartyLeader ? " • Líder (+1/3 tribuna)" : ""}
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  connectionState === "connected"
                    ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-100"
                    : "border-amber-400/40 bg-amber-500/20 text-amber-100"
                }`}
              >
                {connectionState === "connected" ? (
                  <>
                    <Radio className="h-3 w-3" aria-hidden="true" />
                    Ao Vivo
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    Reconectando
                  </>
                )}
              </span>
              {myAttendance && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    myAttendance.status === "PRESENT"
                      ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-100"
                      : "border-amber-400/40 bg-amber-500/20 text-amber-100"
                  }`}
                >
                  {ATTENDANCE_STATUS_LABELS[myAttendance.status]}
                </span>
              )}
            </div>
          </div>

          {session && (
            <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs backdrop-blur-sm">
              <p className="font-bold text-white">{session.title}</p>
              <p className="mt-0.5 text-slate-200 tabular-nums">
                {SESSION_STATUS_LABELS[session.status]} •{" "}
                <strong className="text-white">{SESSION_PHASE_LABELS[session.currentPhase]}</strong>{" "}
                • Quórum:{" "}
                <strong className="text-emerald-200">
                  {snapshot.quorum.presentCount}/{snapshot.quorum.totalCouncilors}
                </strong>
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Card Compacto da Tribuna ao Vivo + Botão "Pedir a Palavra" */}
      {session && (hasActiveSpeaker || isSessionOpenForSpeech) && (
        <div
          className={`rounded-2xl border p-4 shadow-card transition-colors ${
            isMeSpeaking
              ? isTribuneOvertime
                ? "border-2 border-red-500 bg-red-50"
                : tribuneSecondsLeft <= 60
                  ? "border-2 border-amber-500 bg-amber-50"
                  : "border-2 border-emerald-500 bg-emerald-50"
              : "border-line bg-surface-elevated"
          }`}
        >
          {hasActiveSpeaker && tribune && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        isTribuneOvertime
                          ? "red"
                          : isMeSpeaking
                            ? "green"
                            : "navy"
                      }
                      dot
                    >
                      <Mic className="h-3 w-3" aria-hidden="true" />
                      {isTribuneOvertime
                        ? "Tempo Esgotado"
                        : isMeSpeaking
                          ? "Você está com a palavra"
                          : "Tribuna ao Vivo"}
                    </Badge>
                    {tribune.leaderBonusApplied && (
                      <Badge variant="yellow">Líder +1/3</Badge>
                    )}
                  </div>
                  <p className="mt-1 truncate text-sm font-extrabold text-ink">
                    {isMeSpeaking
                      ? `Você está com a palavra — tempo restante ${formatMmSs(tribuneSecondsLeft)}`
                      : `${tribune.speakerName}${tribune.speakerParty ? ` (${tribune.speakerParty})` : ""}`}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {tribune.speechType ?? "Pronunciamento na Tribuna"}
                  </p>
                </div>
                <p
                  className={`shrink-0 font-mono text-2xl font-black tabular-nums sm:text-3xl ${
                    isTribuneOvertime || tribuneSecondsLeft <= 30
                      ? "text-red-700"
                      : tribuneSecondsLeft <= 60
                        ? "text-amber-700"
                        : "text-emerald-700"
                  }`}
                >
                  {formatMmSs(tribuneSecondsLeft)}
                </p>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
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
            </div>
          )}

          {isSessionOpenForSpeech && councilor && !isMeSpeaking && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 ${
                hasActiveSpeaker ? "mt-3 border-t border-line pt-3" : ""
              }`}
            >
              <div className="min-w-0 text-xs">
                {snapshot.mySpeechQueueEntry ? (
                  <p className="font-bold text-amber-900">
                    Você está na fila de oradores ({myQueuePosition}º lugar)
                  </p>
                ) : (
                  <p className="font-semibold text-ink-muted">
                    {snapshot.myTotalSpeechSeconds > 0
                      ? `Seu tempo acumulado na sessão: ${formatMmSs(snapshot.myTotalSpeechSeconds)}`
                      : "Deseja fazer uso da tribuna?"}
                  </p>
                )}
              </div>

              {snapshot.mySpeechQueueEntry ? (
                <Button
                  size="md"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleCancelSpeechRequest()}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Sair da Fila
                </Button>
              ) : (
                <Button
                  size="md"
                  variant="primary"
                  disabled={busy}
                  onClick={() => void handleRequestSpeech()}
                >
                  <Hand className="h-4 w-4" aria-hidden="true" />
                  Pedir a Palavra
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Navegação em 4 Abas com Botões Grandes de Alto Contraste */}
      <div
        role="tablist"
        aria-label="Funcionalidades do Vereador"
        className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface-elevated p-1.5 shadow-card sm:grid-cols-4"
      >
        {(
          [
            { id: "votacao", label: "Votação", icon: Vote },
            { id: "presenca", label: "Presença QR", icon: QrCode },
            { id: "pauta", label: "Ordem do Dia", icon: Gavel },
            { id: "comissoes", label: "Comissões", icon: Users },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[50px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition-all active:scale-[0.98] ${
                active
                  ? "bg-civic-900 text-white shadow-sm"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <AlertBanner variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* ABA 1: VOTAÇÃO EM 2 TOQUES */}
      {activeTab === "votacao" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Vote className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Votação Nominal em 2 Toques
            </CardTitle>
            <CardDescription>
              Toque na opção desejada e confirme no segundo toque (Art. 175 permite retificação apenas com votação aberta).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!activeItem ? (
              <p className="text-sm text-ink-muted">
                Nenhuma matéria ativa na Ordem do Dia no momento.
              </p>
            ) : (
              <>
                <div className="rounded-xl border border-line bg-surface-muted/60 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="navy">{activeItem.proposition.protocolNumber}</Badge>
                    <Badge variant="slate">
                      {activeItem.turnNumber}º Turno • {QUORUM_TYPE_LABELS[activeItem.quorumType]}
                    </Badge>
                    <Badge
                      variant={
                        activeItem.votingStatus === "VOTING_OPEN"
                          ? "green"
                          : activeItem.result === "TIED"
                            ? "orange"
                            : "slate"
                      }
                    >
                      {VOTING_STATUS_LABELS[activeItem.votingStatus]}
                    </Badge>
                  </div>
                  <p className="mt-2 text-base font-bold text-ink">
                    {activeItem.proposition.summary}
                  </p>
                  {activeItem.amendment && (
                    <p className="mt-1 text-xs font-semibold text-amber-800">
                      Emenda nº {activeItem.amendment.number} ({labelPtBr(activeItem.amendment.type)}):{" "}
                      {activeItem.amendment.summary}
                    </p>
                  )}
                </div>

                {/* Bloqueios Regimentais Claros */}
                {isImpeded && (
                  <AlertBanner variant="warning" title="Impedimento Regimental (RI Art. 161)">
                    Você está marcado como IMPEDIDO nesta deliberação. Sua presença conta para quórum, mas o voto é bloqueado.
                  </AlertBanner>
                )}

                {!isPresent && !isImpeded && (
                  <AlertBanner variant="warning" title="Presença não confirmada">
                    Confirme sua presença na aba <strong>Presença QR</strong> antes de votar.
                  </AlertBanner>
                )}

                {isPresident &&
                  activeItem.quorumType === "SIMPLE_MAJORITY" &&
                  activeItem.votingStatus === "VOTING_OPEN" && (
                    <AlertBanner variant="info" title="Regra do Voto do Presidente (RI Art. 33)">
                      Em matérias de Maioria Simples, o Presidente só vota caso haja empate após o encerramento da votação.
                    </AlertBanner>
                  )}

                {canVoteTiebreak && (
                  <AlertBanner variant="warning" title="Voto de Minerva Necessário (RI Art. 33)">
                    A votação encerrou empatada ({activeItem.yesCount} x {activeItem.noCount}). Escolha SIM ou NÃO para desempatar.
                  </AlertBanner>
                )}

                {/* Meu Voto Atual + Retificação Art. 175 */}
                {activeItem.myVote && !isRectifying && (
                  <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-emerald-950">
                        Seu voto registrado:{" "}
                        <strong className="text-lg">
                          {VOTE_CHOICE_LABELS[activeItem.myVote.vote]}
                        </strong>
                      </span>
                      <Badge variant="green">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Auditado
                      </Badge>
                    </div>
                    <p className="font-mono text-[11px] break-all text-emerald-900">
                      Recibo SHA-256: {activeItem.myVote.receiptHash.slice(0, 24)}…
                    </p>
                    {activeItem.votingStatus === "VOTING_OPEN" ? (
                      <Button
                        variant="outline"
                        size="touch"
                        className="w-full"
                        onClick={() => {
                          setIsRectifying(true);
                          setPendingChoice(null);
                        }}
                      >
                        Retificar Voto (Art. 175)
                      </Button>
                    ) : (
                      <p className="text-xs font-semibold text-emerald-900">
                        Votação encerrada — retificação bloqueada conforme RI Art. 175.
                      </p>
                    )}
                  </div>
                )}

                {/* Teclado de 2 Toques */}
                {showVotingPad && (
                  <div className="space-y-3">
                    {!pendingChoice ? (
                      <div className="grid gap-3">
                        <Button
                          variant="success"
                          size="touch"
                          className="min-h-[60px] w-full rounded-2xl text-xl shadow-glow-emerald"
                          disabled={busy}
                          onClick={() => setPendingChoice("YES")}
                        >
                          SIM (A Favor)
                        </Button>
                        <Button
                          variant="danger"
                          size="touch"
                          className="min-h-[60px] w-full rounded-2xl text-xl shadow-sm"
                          disabled={busy}
                          onClick={() => setPendingChoice("NO")}
                        >
                          NÃO (Contrário)
                        </Button>
                        {!canVoteTiebreak && (
                          <Button
                            variant="outline"
                            size="touch"
                            className="min-h-[60px] w-full rounded-2xl border-2 border-amber-400 bg-amber-50 text-lg font-extrabold text-amber-950 hover:bg-amber-100"
                            disabled={busy}
                            onClick={() => setPendingChoice("ABSTAIN")}
                          >
                            ABSTENÇÃO
                          </Button>
                        )}
                        {isRectifying && (
                          <Button
                            variant="ghost"
                            size="md"
                            onClick={() => setIsRectifying(false)}
                          >
                            Manter voto anterior
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div
                        role="dialog"
                        aria-label="Confirmação do segundo toque de voto"
                        className="rounded-xl border-2 border-civic-900 bg-civic-50 p-4 space-y-3"
                      >
                        <p className="flex items-center gap-2 text-base font-extrabold text-civic-950">
                          <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
                          2º Toque — Confirmar voto: {VOTE_CHOICE_LABELS[pendingChoice]}?
                        </p>
                        <p className="text-xs text-ink-muted">
                          Matéria: {activeItem.proposition.protocolNumber}. O registro será gravado na Trilha de Auditoria Imutável.
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Button
                            variant="primary"
                            size="touch"
                            disabled={busy}
                            onClick={() => void handleConfirmVote()}
                          >
                            {busy ? "Registrando..." : `Confirmar ${VOTE_CHOICE_LABELS[pendingChoice]}`}
                          </Button>
                          <Button
                            variant="outline"
                            size="touch"
                            disabled={busy}
                            onClick={() => setPendingChoice(null)}
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeItem.result && (
                  <div className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-center text-sm font-bold text-ink">
                    Resultado: {VOTING_RESULT_LABELS[activeItem.result]} ({activeItem.yesCount} SIM •{" "}
                    {activeItem.noCount} NÃO • {activeItem.abstainCount} ABST.)
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* ABA 2: PRESENÇA ANTIFRAUDE EM 3 CAMADAS */}
      {activeTab === "presenca" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Presença Antifraude (3 Camadas)
            </CardTitle>
            <CardDescription>
              Validação simultânea de GPS (raio {snapshot.config.plenaryRadiusMeters}m), rede Wi-Fi do Plenário e QR Code rotativo do Painel TV.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {myAttendance?.status === "PRESENT" ? (
              <AlertBanner variant="success" title="Presença já confirmada nesta sessão">
                Método: {myAttendance.checkinMethod === "PWA_FULL_VERIFIED" ? "PWA 3 Camadas" : "Contingência da Mesa"}{" "}
                • Registrada em {formatDateTimeBR(myAttendance.checkedInAt)}.
              </AlertBanner>
            ) : !session?.attendanceOpen ? (
              <AlertBanner variant="info" title="Lista de presença fechada">
                Aguarde a Mesa Diretora abrir a lista de presença e exibir o QR Code no Painel TV.
              </AlertBanner>
            ) : (
              <form onSubmit={handleSubmitCheckin} className="space-y-4">
                <div className="rounded-xl border border-line bg-surface-muted/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-ink">
                      1. Leitura do QR Code na TV (Câmera)
                    </span>
                    <Badge variant={qrToken ? "green" : "slate"}>
                      {qrToken ? "QR Lido" : "Aguardando"}
                    </Badge>
                  </div>

                  {cameraOpen ? (
                    <QrCameraScanner
                      onScan={(code) => void handleQrScanned(code)}
                      onClose={() => setCameraOpen(false)}
                    />
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      size="touch"
                      className="w-full"
                      disabled={busy}
                      onClick={handleOpenQrCamera}
                    >
                      <Camera className="h-5 w-5" aria-hidden="true" />
                      {qrToken ? "Ler Novo QR Code na TV" : "Ler QR Code na TV com a Câmera"}
                    </Button>
                  )}

                  {qrToken && (
                    <p className="text-xs font-semibold text-emerald-800">
                      ✓ QR Code capturado automaticamente pela câmera.
                    </p>
                  )}

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowManualQr((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-civic-800 underline underline-offset-2 hover:text-civic-950"
                    >
                      <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                      {showManualQr
                        ? "Ocultar digitação manual"
                        : "Problemas com a câmera? Digitar código manualmente"}
                    </button>
                  </div>

                  {showManualQr && (
                    <div className="space-y-1.5 pt-1">
                      <label htmlFor="qr-token-input" className="block text-xs font-bold text-ink">
                        Código manual exibido na TV
                      </label>
                      <input
                        id="qr-token-input"
                        type="text"
                        value={qrToken}
                        onChange={(e) => setQrToken(e.target.value)}
                        placeholder="Digite o código exibido na TV"
                        className="min-h-[48px] w-full rounded-lg border border-line bg-surface-elevated px-3.5 py-2 font-mono text-base uppercase text-ink"
                      />
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-line bg-surface-muted/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-ink">
                      2. Localização GPS e Wi-Fi do Plenário
                    </span>
                    <Badge variant={latitude && longitude ? "green" : "slate"}>
                      {latitude && longitude ? "GPS Pronto" : "Automático"}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {gpsStatus}. A rede Wi-Fi do Plenário é validada automaticamente pelo servidor.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={handleCaptureGps}
                  >
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    Atualizar Localização GPS
                  </Button>
                </div>

                {(showManualQr || qrToken) && (
                  <Button
                    type="submit"
                    variant="success"
                    size="touch"
                    className="w-full"
                    disabled={busy}
                  >
                    {busy ? "Validando 3 camadas..." : "Confirmar Presença no Plenário"}
                  </Button>
                )}
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* ABA 3: ORDEM DO DIA */}
      {activeTab === "pauta" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ClipboardList className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Ordem do Dia e Pareceres
            </CardTitle>
            <CardDescription>
              Proposições em pauta, textos integrais, pareceres das comissões e emendas vinculadas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.agendaItems.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhum item na pauta desta sessão.</p>
            ) : (
              snapshot.agendaItems.map((item) => {
                const isExpanded = expandedPropId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-line bg-surface-elevated p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="navy">
                          #{item.orderIndex} • {item.proposition.protocolNumber}
                        </Badge>
                        <Badge variant="slate">{QUORUM_TYPE_LABELS[item.quorumType]}</Badge>
                      </div>
                      <Badge
                        variant={
                          item.votingStatus === "VOTING_OPEN"
                            ? "green"
                            : item.votingStatus === "PROCLAIMED"
                              ? "diamond"
                              : "slate"
                        }
                      >
                        {VOTING_STATUS_LABELS[item.votingStatus]}
                      </Badge>
                    </div>

                    <p className="text-sm font-bold text-ink">{item.proposition.summary}</p>
                    <p className="text-xs text-ink-muted">
                      Autor: {item.proposition.authorName} • Pareceres:{" "}
                      {item.committeeReviews.length} • Emendas: {item.amendments.length}
                    </p>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setExpandedPropId(isExpanded ? null : item.id)}
                    >
                      {isExpanded ? "Ocultar Detalhes" : "Ler Texto e Pareceres"}
                    </Button>

                    {isExpanded && (
                      <div className="mt-2 space-y-3 border-t border-line pt-3 text-xs">
                        <div>
                          <p className="font-bold text-ink">Texto Integral / Ementa:</p>
                          <p className="mt-1 whitespace-pre-line leading-relaxed text-ink-muted">
                            {item.propositionFullText}
                          </p>
                        </div>

                        {item.committeeReviews.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="font-bold text-ink">Pareceres das Comissões:</p>
                            {item.committeeReviews.map((rev) => (
                              <div
                                key={rev.id}
                                className="rounded-lg bg-surface-muted p-2.5"
                              >
                                <p className="font-bold text-ink">
                                  {rev.committeeCode} — {labelPtBr(rev.opinionResult ?? rev.status)}
                                  {rev.rapporteurName ? ` (Rel. ${rev.rapporteurName})` : ""}
                                </p>
                                {rev.opinionText && (
                                  <p className="mt-1 text-ink-muted">{rev.opinionText}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {item.amendments.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="font-bold text-ink">Emendas:</p>
                            {item.amendments.map((am) => (
                              <div
                                key={am.id}
                                className="rounded-lg border border-amber-200 bg-amber-50 p-2.5"
                              >
                                <p className="font-bold text-amber-950">
                                  Emenda nº {am.number} ({labelPtBr(am.type)}) — {am.authorName}
                                </p>
                                <p className="mt-1 text-amber-900">{am.summary}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      {/* ABA 4: MINHAS COMISSÕES */}
      {activeTab === "comissoes" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Scale className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Minhas Comissões Permanentes
            </CardTitle>
            <CardDescription>
              Proposições pendentes de parecer, prazos regimentais e controle de faltas (Art. 46).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {snapshot.myCommittees.length === 0 ? (
              <p className="text-sm text-ink-muted">
                Você não integra comissões permanentes no momento (RI Art. 40 §2º aplica-se ao Presidente).
              </p>
            ) : (
              snapshot.myCommittees.map((com) => (
                <div
                  key={com.committeeId}
                  className="rounded-xl border border-line bg-surface-elevated p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-civic-950">
                        {com.committeeCode} — {com.committeeName}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Função: <strong>{labelCommitteeMemberRole(com.memberRole)}</strong> • Faltas consecutivas:{" "}
                        {com.consecutiveAbsences}/{com.absenceAlertThresholdConsecutive} •
                        Intercaladas: {com.intercalatedAbsences}/
                        {com.absenceAlertThresholdIntercalated}
                      </p>
                    </div>
                    <Badge variant={com.reviews.length > 0 ? "yellow" : "green"}>
                      {com.reviews.length} pendente(s)
                    </Badge>
                  </div>

                  {com.reviews.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      Nenhuma matéria pendente de parecer nesta comissão.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {com.reviews.map((rev) => (
                        <div
                          key={rev.reviewId}
                          className="rounded-lg border border-line/70 bg-surface-muted/50 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold text-ink">{rev.protocolNumber}</span>
                            <div className="flex items-center gap-1">
                              {rev.isRapporteur && (
                                <Badge variant="navy">Você é Relator</Badge>
                              )}
                              <Badge variant={rev.status === "OVERDUE" ? "red" : "yellow"}>
                                Prazo: {formatDateBR(rev.deadlineAt)}
                              </Badge>
                            </div>
                          </div>
                          <p className="mt-1 text-ink-muted">{rev.propositionSummary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

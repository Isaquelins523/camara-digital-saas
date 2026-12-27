import type { TribuneSpeechOption, TribuneStateSnapshot } from "./types";

const SPEECH_KEY_LABELS: Record<string, string> = {
  retificacaoAtaMin: "Retificação da Ata (Art. 156)",
  questaoOrdemMin: "Questão de Ordem (Art. 156)",
  aparteMin: "Aparte (Art. 156)",
  requerimentoMin: "Discussão de Requerimento (Art. 156)",
  encaminhamentoMin: "Encaminhamento de Votação (Art. 156)",
  grandeExpedienteMin: "Grande Expediente (Art. 133)",
  consideracoesFinaisMin: "Considerações Finais (Art. 135)",
  discussaoPlMin: "Discussão de Projeto / Decreto / Veto (Art. 156)",
  orcamentoContasCassacaoMin: "Orçamento / Contas / Cassação (Art. 156)",
};

const DEFAULT_TRIBUNE_TIMES: Record<string, number> = {
  retificacaoAtaMin: 3,
  questaoOrdemMin: 3,
  aparteMin: 3,
  requerimentoMin: 5,
  encaminhamentoMin: 5,
  grandeExpedienteMin: 5,
  consideracoesFinaisMin: 5,
  discussaoPlMin: 10,
  orcamentoContasCassacaoMin: 15,
};

export function parseTribuneConfig(tribuneTimesJson: unknown): {
  leaderBonusFraction: number;
  options: TribuneSpeechOption[];
} {
  const raw =
    tribuneTimesJson && typeof tribuneTimesJson === "object" && !Array.isArray(tribuneTimesJson)
      ? (tribuneTimesJson as Record<string, unknown>)
      : {};

  const rawFraction = Number(raw.leaderBonusFraction);
  const leaderBonusFraction =
    Number.isFinite(rawFraction) && rawFraction >= 0 && rawFraction <= 1
      ? rawFraction
      : 1 / 3;

  const entries: Array<[string, number]> = [];
  for (const [k, v] of Object.entries(raw)) {
    if (k === "leaderBonusFraction") continue;
    const mins = Number(v);
    if (Number.isFinite(mins) && mins > 0) {
      entries.push([k, mins]);
    }
  }

  if (entries.length === 0) {
    for (const [k, mins] of Object.entries(DEFAULT_TRIBUNE_TIMES)) {
      entries.push([k, mins]);
    }
  }

  const options: TribuneSpeechOption[] = entries.map(([key, minutes]) => {
    const baseSeconds = Math.round(minutes * 60);
    const leaderSeconds = computeTribuneSeconds(baseSeconds, true, leaderBonusFraction);
    return {
      key,
      label: SPEECH_KEY_LABELS[key] ?? key,
      minutes,
      baseSeconds,
      leaderSeconds,
    };
  });

  return { leaderBonusFraction, options };
}

/**
 * Calcula duração oficial em segundos aplicando bônus de +1/3 para Líderes Partidários (RI Art. 82).
 */
export function computeTribuneSeconds(
  baseSeconds: number,
  isPartyLeader: boolean,
  leaderBonusFraction: number
): number {
  if (!isPartyLeader || leaderBonusFraction <= 0) {
    return Math.max(1, Math.round(baseSeconds));
  }
  return Math.max(1, Math.round(baseSeconds * (1 + leaderBonusFraction)));
}

/**
 * Calcula segundos restantes reais da tribuna considerando `tribuneRunning` e `tribuneStartedAt`.
 */
export function computeLiveTribuneRemainingSeconds(params: {
  tribuneRemainingSeconds: number | null;
  tribuneDurationSeconds: number | null;
  tribuneRunning: boolean;
  tribuneStartedAt: Date | null;
  nowMs?: number;
}): number {
  const nowMs = params.nowMs ?? Date.now();
  const baseRemaining = Math.max(
    0,
    params.tribuneRemainingSeconds ?? params.tribuneDurationSeconds ?? 0
  );

  if (!params.tribuneRunning || !params.tribuneStartedAt) {
    return baseRemaining;
  }

  const elapsedSeconds = Math.max(
    0,
    Math.floor((nowMs - params.tribuneStartedAt.getTime()) / 1000)
  );
  return Math.max(0, baseRemaining - elapsedSeconds);
}

export function buildTribuneSnapshot(
  session: {
    tribuneSpeakerId: string | null;
    tribuneSpeechType: string | null;
    tribuneLeaderBonusApplied: boolean;
    tribuneDurationSeconds: number | null;
    tribuneRemainingSeconds: number | null;
    tribuneRunning: boolean;
    tribuneStartedAt: Date | null;
    tribuneSpeaker?: {
      id: string;
      parliamentaryName: string;
      party: string;
      isPartyLeader: boolean;
    } | null;
  },
  nowMs: number = Date.now()
): TribuneStateSnapshot {
  const remainingSeconds = computeLiveTribuneRemainingSeconds({
    tribuneRemainingSeconds: session.tribuneRemainingSeconds,
    tribuneDurationSeconds: session.tribuneDurationSeconds,
    tribuneRunning: session.tribuneRunning,
    tribuneStartedAt: session.tribuneStartedAt,
    nowMs,
  });

  return {
    speakerId: session.tribuneSpeakerId,
    speakerName: session.tribuneSpeaker?.parliamentaryName ?? null,
    speakerParty: session.tribuneSpeaker?.party ?? null,
    isPartyLeader: session.tribuneSpeaker?.isPartyLeader ?? false,
    speechType: session.tribuneSpeechType,
    leaderBonusApplied: session.tribuneLeaderBonusApplied,
    durationSeconds: session.tribuneDurationSeconds ?? 0,
    remainingSeconds,
    running: session.tribuneRunning && remainingSeconds > 0,
    startedAt: session.tribuneStartedAt ? session.tribuneStartedAt.toISOString() : null,
  };
}

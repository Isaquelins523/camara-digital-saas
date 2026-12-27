import type {
  AmendmentType,
  ChamberRegimentConfig,
  CommitteeOpinionResult,
  CommitteeVoteChoice,
  PropositionOrigin,
  PropositionType,
  QuorumType,
  TramitationRegime,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateCommitteeDeadline, type RegimeKind } from "@/lib/regiment";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export interface RegimentConfigDefaults {
  councilorsCount: number;
  maxCommitteesPerCouncilor: number;
  presidentCanJoinCommittee: boolean;
  committeeAbsenceDismissalConsecutive: number;
  committeeAbsenceDismissalIntercalated: number;
  protocolAdvanceHours: number;
  agendaDeliveryAdvanceHours: number;
  committeeDeadlineOrdinaryDays: number;
  committeeDeadlineUrgencyDays: number;
  committeeDeadlineSpecialDays: number;
  committeeViewRequestDays: number;
  committeeAvocationHours: number;
  lomAmendmentIntersticeDays: number;
  autographDeadlineBusinessDays: number;
  sanctionVetoDeadlineBusinessDays: number;
  vetoJudgmentDeadlineDays: number;
  mayorAccountsDeadlineDays: number;
  officialGazetteDeadlineDays: number;
}

export function extractRegimentConfig(
  cfg?: Partial<ChamberRegimentConfig> | null
): RegimentConfigDefaults {
  return {
    councilorsCount: cfg?.councilorsCount ?? 9,
    maxCommitteesPerCouncilor: cfg?.maxCommitteesPerCouncilor ?? 2,
    presidentCanJoinCommittee: cfg?.presidentCanJoinCommittee ?? false,
    committeeAbsenceDismissalConsecutive: cfg?.committeeAbsenceDismissalConsecutive ?? 3,
    committeeAbsenceDismissalIntercalated: cfg?.committeeAbsenceDismissalIntercalated ?? 5,
    protocolAdvanceHours: cfg?.protocolAdvanceHours ?? 48,
    agendaDeliveryAdvanceHours: cfg?.agendaDeliveryAdvanceHours ?? 24,
    committeeDeadlineOrdinaryDays: cfg?.committeeDeadlineOrdinaryDays ?? 10,
    committeeDeadlineUrgencyDays: cfg?.committeeDeadlineUrgencyDays ?? 5,
    committeeDeadlineSpecialDays: cfg?.committeeDeadlineSpecialDays ?? 20,
    committeeViewRequestDays: cfg?.committeeViewRequestDays ?? 3,
    committeeAvocationHours: cfg?.committeeAvocationHours ?? 48,
    lomAmendmentIntersticeDays: cfg?.lomAmendmentIntersticeDays ?? 10,
    autographDeadlineBusinessDays: cfg?.autographDeadlineBusinessDays ?? 10,
    sanctionVetoDeadlineBusinessDays: cfg?.sanctionVetoDeadlineBusinessDays ?? 15,
    vetoJudgmentDeadlineDays: cfg?.vetoJudgmentDeadlineDays ?? 30,
    mayorAccountsDeadlineDays: cfg?.mayorAccountsDeadlineDays ?? 90,
    officialGazetteDeadlineDays: cfg?.officialGazetteDeadlineDays ?? 10,
  };
}

export async function getChamberRegimentConfig(
  chamberId: string
): Promise<RegimentConfigDefaults> {
  const cfg = await prisma.chamberRegimentConfig.findUnique({
    where: { chamberId },
  });
  return extractRegimentConfig(cfg);
}

/**
 * Soma dias úteis (segunda a sexta) a partir de uma data.
 */
export function addBusinessDays(fromDate: Date, businessDays: number): Date {
  const result = new Date(fromDate.getTime());
  let remaining = Math.max(0, Math.floor(businessDays));
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    const day = result.getUTCDay();
    if (day !== 0 && day !== 6) {
      remaining -= 1;
    }
  }
  return result;
}

/**
 * Verifica se a proposição trata de matéria especial com prazo dobrado nas comissões (RI Art. 53 §1º, 179, 183 §2º, 184).
 */
export function isSpecialBudgetOrCodeMatter(
  type: PropositionType,
  summary: string
): boolean {
  if (type === "CONTAS_PREFEITO" || type === "PLC") {
    return true;
  }
  const normalized = summary
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /\b(ppa|ldo|loa|orcamento|orcamentaria|diretrizes orcamentarias|plano plurianual|codigo tributario|codigo de obras|codigo de posturas|estatuto|plano diretor)\b/.test(
    normalized
  );
}

/**
 * Retorna padrões regimentais iniciais conforme tipo de proposição e regime (RI Art. 99, 100, 143–144, 157–159).
 */
export function getPropositionRegimentalDefaults(
  type: PropositionType,
  regime: TramitationRegime
): {
  requiresCommitteeOpinion: boolean;
  requiredTurns: number;
  defaultQuorumType: QuorumType;
  defaultOrigin: PropositionOrigin;
} {
  if (type === "INDICACAO" || type === "REQUERIMENTO" || type === "MOCAO" || type === "OFICIO") {
    return {
      requiresCommitteeOpinion: false,
      requiredTurns: 1,
      defaultQuorumType: "SIMPLE_MAJORITY",
      defaultOrigin: "LEGISLATIVE",
    };
  }

  if (type === "EMENDA_LOM") {
    return {
      requiresCommitteeOpinion: true,
      requiredTurns: 2,
      defaultQuorumType: "TWO_THIRDS",
      defaultOrigin: "LEGISLATIVE",
    };
  }

  if (type === "CONTAS_PREFEITO") {
    return {
      requiresCommitteeOpinion: true,
      requiredTurns: 1,
      defaultQuorumType: "TWO_THIRDS",
      defaultOrigin: "TCE",
    };
  }

  if (type === "VETO") {
    return {
      requiresCommitteeOpinion: true,
      requiredTurns: 1,
      defaultQuorumType: "ABSOLUTE_MAJORITY",
      defaultOrigin: "EXECUTIVE",
    };
  }

  if (type === "DECRETO_LEGISLATIVO" || type === "RESOLUCAO") {
    return {
      requiresCommitteeOpinion: true,
      requiredTurns: 1,
      defaultQuorumType: "SIMPLE_MAJORITY",
      defaultOrigin: "LEGISLATIVE",
    };
  }

  if (type === "PLC") {
    return {
      requiresCommitteeOpinion: true,
      requiredTurns: regime === "URGENCY_SIMPLE" || regime === "URGENCY_SPECIAL" ? 1 : 2,
      defaultQuorumType: "ABSOLUTE_MAJORITY",
      defaultOrigin: "EXECUTIVE",
    };
  }

  // PL_EXECUTIVE / PL_LEGISLATIVE
  return {
    requiresCommitteeOpinion: true,
    requiredTurns: regime === "URGENCY_SIMPLE" || regime === "URGENCY_SPECIAL" ? 1 : 2,
    defaultQuorumType: "SIMPLE_MAJORITY",
    defaultOrigin: type === "PL_EXECUTIVE" ? "EXECUTIVE" : "LEGISLATIVE",
  };
}

/**
 * Avalia antecedência mínima de protocolo (RI Art. 102 — padrão 48h antes da próxima sessão ordinária agendada).
 */
export async function evaluateProtocolAdvance(params: {
  chamberId: string;
  protocolledAt: Date;
  protocolAdvanceHours: number;
}): Promise<{
  lateForNextSession: boolean;
  nextSessionId: string | null;
  nextSessionNumber: number | null;
  nextSessionScheduledAt: Date | null;
  hoursUntilNextSession: number | null;
}> {
  const nextSession = await prisma.legislativeSession.findFirst({
    where: {
      chamberId: params.chamberId,
      status: "SCHEDULED",
      scheduledAt: { gt: params.protocolledAt },
    },
    orderBy: { scheduledAt: "asc" },
    select: { id: true, number: true, scheduledAt: true },
  });

  if (!nextSession) {
    return {
      lateForNextSession: false,
      nextSessionId: null,
      nextSessionNumber: null,
      nextSessionScheduledAt: null,
      hoursUntilNextSession: null,
    };
  }

  const hoursUntil = (nextSession.scheduledAt.getTime() - params.protocolledAt.getTime()) / MS_PER_HOUR;
  return {
    lateForNextSession: hoursUntil < params.protocolAdvanceHours,
    nextSessionId: nextSession.id,
    nextSessionNumber: nextSession.number,
    nextSessionScheduledAt: nextSession.scheduledAt,
    hoursUntilNextSession: Math.round(hoursUntil * 100) / 100,
  };
}

/**
 * Valida se a entrega digital da pauta/cópias observou a antecedência regimental (RI Art. 110 §1º, 128 §2º, 134 §9º — 24h).
 */
export function evaluateAgendaDeliveryAdvance(params: {
  deliveredAt: Date;
  scheduledAt: Date;
  agendaDeliveryAdvanceHours: number;
}): {
  onTime: boolean;
  hoursBeforeSession: number;
} {
  const hoursBeforeSession =
    (params.scheduledAt.getTime() - params.deliveredAt.getTime()) / MS_PER_HOUR;
  return {
    onTime: hoursBeforeSession >= params.agendaDeliveryAdvanceHours,
    hoursBeforeSession: Math.round(hoursBeforeSession * 100) / 100,
  };
}

/**
 * Calcula prazo da comissão usando o motor regimental central.
 */
export function computeReviewDeadline(params: {
  config: RegimentConfigDefaults;
  regime: RegimeKind;
  propositionType: PropositionType;
  summary: string;
  fromDate: Date;
  isAmendment?: boolean;
}): Date {
  const effectiveRegime: RegimeKind = params.isAmendment ? "URGENCY_SIMPLE" : params.regime;
  return calculateCommitteeDeadline({
    config: params.config,
    regime: effectiveRegime,
    isSpecialMatter: !params.isAmendment && isSpecialBudgetOrCodeMatter(params.propositionType, params.summary),
    fromDate: params.fromDate,
  });
}

/**
 * Consolida votos individuais de comissão em parecer colegiado.
 * REGRA CRÍTICA (RI Art. 57 §1º):
 * - `UNCONSTITUTIONAL_UNANIMOUS` somente quando `isMandatoryFirst === true` (CLJRF)
 *   e TODOS os membros ativos votaram `CONTRARY` (ou inconstitucionalidade unânime).
 */
export function consolidateCommitteeOpinion(params: {
  isMandatoryFirst: boolean;
  activeMemberCount: number;
  votes: Array<{ vote: CommitteeVoteChoice }>;
  unconstitutionalFlag?: boolean;
}): {
  allActiveMembersVoted: boolean;
  opinionResult: CommitteeOpinionResult;
  counts: Record<CommitteeVoteChoice, number>;
} {
  const counts: Record<CommitteeVoteChoice, number> = {
    FAVORABLE: 0,
    CONTRARY: 0,
    FAVORABLE_WITH_AMENDMENT: 0,
    SEPARATE_VOTE: 0,
    ABSTENTION: 0,
  };

  for (const v of params.votes) {
    counts[v.vote] = (counts[v.vote] ?? 0) + 1;
  }

  const allActiveMembersVoted =
    params.activeMemberCount > 0 && params.votes.length >= params.activeMemberCount;

  const everyoneContrary =
    allActiveMembersVoted &&
    counts.CONTRARY === params.activeMemberCount &&
    params.votes.length === params.activeMemberCount;

  if (
    params.isMandatoryFirst &&
    everyoneContrary &&
    params.unconstitutionalFlag !== false
  ) {
    return {
      allActiveMembersVoted,
      opinionResult: "UNCONSTITUTIONAL_UNANIMOUS",
      counts,
    };
  }

  const positiveCount = counts.FAVORABLE + counts.FAVORABLE_WITH_AMENDMENT;
  const negativeCount = counts.CONTRARY + counts.SEPARATE_VOTE;

  if (negativeCount > positiveCount) {
    return {
      allActiveMembersVoted,
      opinionResult: "CONTRARY",
      counts,
    };
  }

  if (counts.FAVORABLE_WITH_AMENDMENT > 0 && positiveCount >= negativeCount) {
    return {
      allActiveMembersVoted,
      opinionResult: "FAVORABLE_WITH_AMENDMENT",
      counts,
    };
  }

  return {
    allActiveMembersVoted,
    opinionResult: "FAVORABLE",
    counts,
  };
}

export const PROPOSITION_TYPE_LABELS: Record<PropositionType, string> = {
  PL_EXECUTIVE: "Projeto de Lei do Executivo",
  PL_LEGISLATIVE: "Projeto de Lei do Legislativo",
  PLC: "Projeto de Lei Complementar",
  EMENDA_LOM: "Proposta de Emenda à Lei Orgânica",
  DECRETO_LEGISLATIVO: "Projeto de Decreto Legislativo",
  RESOLUCAO: "Projeto de Resolução",
  INDICACAO: "Indicação",
  REQUERIMENTO: "Requerimento",
  MOCAO: "Moção",
  VETO: "Veto do Executivo",
  CONTAS_PREFEITO: "Julgamento das Contas do Prefeito",
  OFICIO: "Ofício",
};

export const AMENDMENT_TYPE_LABELS: Record<AmendmentType, string> = {
  SUPPRESSIVE: "Supressiva",
  MODIFICATIVE: "Modificativa",
  ADDITIVE: "Aditiva",
  SUBSTITUTIVE: "Substitutiva",
};

export function daysBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / MS_PER_DAY;
}

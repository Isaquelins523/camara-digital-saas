/**
 * Motor de Regras Regimentais (Base: Regimento Interno Res. 03/2012 & LOM Angical do Piauí-PI)
 * TODOS os parâmetros vêm de `RegimentRulesInput` (ChamberRegimentConfig), nunca fixos no código.
 */

export interface RegimentRulesInput {
  councilorsCount: number;
  maxCommitteesPerCouncilor: number;
  presidentCanJoinCommittee: boolean;
  committeeDeadlineOrdinaryDays: number;
  committeeDeadlineUrgencyDays: number;
  committeeDeadlineSpecialDays: number;
  quorumOpeningNumerator: number;
  quorumOpeningDenominator: number;
  plenaryLatitude: number;
  plenaryLongitude: number;
  plenaryRadiusMeters: number;
  plenaryWifiCidrs: string[];
}

export type QuorumKind = "SIMPLE_MAJORITY" | "ABSOLUTE_MAJORITY" | "TWO_THIRDS";
export type RegimeKind = "ORDINARY" | "PRIORITY" | "URGENCY_SIMPLE" | "URGENCY_SPECIAL";

/**
 * RI Art. 40 §2º e Art. 44 §2º:
 * - Presidente da Câmara NÃO pode participar de Comissão Permanente, CPI ou Processante.
 * - Mesmo Vereador pode integrar no máximo N Comissões Permanentes (padrão Angical: 2).
 */
export function canCouncilorJoinCommittee(params: {
  config: Pick<RegimentRulesInput, "presidentCanJoinCommittee" | "maxCommitteesPerCouncilor">;
  boardRole: string;
  committeeType: "PERMANENT" | "TEMPORARY" | "CPI" | "PROCESSANTE";
  activePermanentCommitteeCount: number;
}): { allowed: boolean; reason?: string } {
  const { config, boardRole, committeeType, activePermanentCommitteeCount } = params;

  if (
    boardRole === "PRESIDENT" &&
    !config.presidentCanJoinCommittee &&
    (committeeType === "PERMANENT" || committeeType === "CPI" || committeeType === "PROCESSANTE")
  ) {
    return {
      allowed: false,
      reason: "O Presidente da Câmara não pode integrar Comissão Permanente, CPI ou Processante (RI Art. 40 §2º).",
    };
  }

  if (
    committeeType === "PERMANENT" &&
    activePermanentCommitteeCount >= config.maxCommitteesPerCouncilor
  ) {
    return {
      allowed: false,
      reason: `O vereador atingiu o limite máximo de ${config.maxCommitteesPerCouncilor} Comissões Permanentes (RI Art. 44 §2º).`,
    };
  }

  return { allowed: true };
}

/**
 * RI Art. 53: Calcula prazo legal de emissão de parecer em comissão.
 * - Urgência / Emendas: metade (padrão 5 dias)
 * - Orçamento / Códigos / Contas TCE: dobro (padrão 20 dias)
 * - Ordinário: padrão (10 dias)
 */
export function calculateCommitteeDeadline(params: {
  config: Pick<
    RegimentRulesInput,
    "committeeDeadlineOrdinaryDays" | "committeeDeadlineUrgencyDays" | "committeeDeadlineSpecialDays"
  >;
  regime: RegimeKind;
  isSpecialMatter?: boolean; // PPA/LDO/LOA, Códigos, Contas TCE
  fromDate: Date;
}): Date {
  const { config, regime, isSpecialMatter = false, fromDate } = params;
  let days = config.committeeDeadlineOrdinaryDays;

  if (regime === "URGENCY_SIMPLE" || regime === "URGENCY_SPECIAL") {
    days = config.committeeDeadlineUrgencyDays;
  } else if (isSpecialMatter) {
    days = config.committeeDeadlineSpecialDays;
  }

  const deadline = new Date(fromDate.getTime());
  deadline.setUTCDate(deadline.getUTCDate() + days);
  return deadline;
}

/**
 * RI Art. 111 §2º: Trava Regimental de Pauta.
 * Bloqueia inclusão na Ordem do Dia enquanto faltarem pareceres obrigatórios,
 * salvo Indicações/Requerimentos (requiresCommitteeOpinion = false) ou dispensa/urgência auditada.
 * RI Art. 57 §1º: Parecer contrário unânime da comissão de justiça (isMandatoryFirst) por
 * inconstitucionalidade arquiva a proposição, EXCETO veto (propositionType === "VETO").
 */
export function evaluateAgendaLock(params: {
  requiresCommitteeOpinion: boolean;
  agendaLockBypassed: boolean;
  propositionType?: string;
  reviews: Array<{
    committeeCode: string;
    isMandatoryFirst?: boolean;
    status: string;
    opinionResult?: string | null;
  }>;
}): { allowed: boolean; pendingCommittees: string[]; archivedUnconstitutional: boolean; reason?: string } {
  const { requiresCommitteeOpinion, agendaLockBypassed, propositionType, reviews } = params;

  const isVeto = propositionType === "VETO";
  const justiceUnconstitutional = !isVeto && reviews.some((r) => {
    const isJusticeCommittee =
      typeof r.isMandatoryFirst === "boolean"
        ? r.isMandatoryFirst
        : r.committeeCode === "CLJRF" || r.committeeCode === "CCJ";
    return isJusticeCommittee && r.opinionResult === "UNCONSTITUTIONAL_UNANIMOUS";
  });

  if (justiceUnconstitutional) {
    return {
      allowed: false,
      pendingCommittees: [],
      archivedUnconstitutional: true,
      reason:
        "Parecer unânime da comissão de legislação e justiça por inconstitucionalidade arquiva a proposição, exceto veto (RI Art. 57 §1º).",
    };
  }

  if (!requiresCommitteeOpinion || agendaLockBypassed) {
    return { allowed: true, pendingCommittees: [], archivedUnconstitutional: false };
  }

  if (reviews.length === 0) {
    return {
      allowed: false,
      pendingCommittees: ["DESPACHO_PENDENTE"],
      archivedUnconstitutional: false,
      reason: "Proposição ainda não foi distribuída às comissões obrigatórias (RI Art. 111 §2º).",
    };
  }

  const pendingCommittees = reviews
    .filter((r) => r.status !== "CONCLUDED" && r.status !== "DISPENSED_BY_PLENARY")
    .map((r) => r.committeeCode);

  if (pendingCommittees.length > 0) {
    return {
      allowed: false,
      pendingCommittees,
      archivedUnconstitutional: false,
      reason: `Trava regimental ativa: faltam pareceres de ${pendingCommittees.join(", ")} (RI Art. 111 §2º).`,
    };
  }

  return { allowed: true, pendingCommittees: [], archivedUnconstitutional: false };
}

/**
 * RI Art. 126, 157, 158, 159: Quóruns de abertura, deliberação e apuração de votação.
 */
export function getOpeningQuorumMin(
  config: Pick<RegimentRulesInput, "councilorsCount" | "quorumOpeningNumerator" | "quorumOpeningDenominator">
): number {
  return Math.ceil(
    (config.councilorsCount * config.quorumOpeningNumerator) / config.quorumOpeningDenominator
  );
}

export function getAbsoluteMajorityMin(councilorsCount: number): number {
  return Math.floor(councilorsCount / 2) + 1;
}

export function getTwoThirdsMin(councilorsCount: number): number {
  return Math.ceil((councilorsCount * 2) / 3);
}

export function calculateVotingOutcome(params: {
  councilorsCount: number;
  quorumType: QuorumKind;
  presentCount: number;
  yesCount: number;
  noCount: number;
}): {
  hasDeliberationQuorum: boolean;
  requiredYesVotes: number;
  result: "APPROVED" | "REJECTED" | "TIED" | "NO_QUORUM";
} {
  const { councilorsCount, quorumType, presentCount, yesCount, noCount } = params;
  const deliberationMin = getAbsoluteMajorityMin(councilorsCount);

  if (presentCount < deliberationMin) {
    return {
      hasDeliberationQuorum: false,
      requiredYesVotes: deliberationMin,
      result: "NO_QUORUM",
    };
  }

  if (quorumType === "TWO_THIRDS") {
    const required = getTwoThirdsMin(councilorsCount);
    return {
      hasDeliberationQuorum: true,
      requiredYesVotes: required,
      result: yesCount >= required ? "APPROVED" : "REJECTED",
    };
  }

  if (quorumType === "ABSOLUTE_MAJORITY") {
    const required = deliberationMin;
    return {
      hasDeliberationQuorum: true,
      requiredYesVotes: required,
      result: yesCount >= required ? "APPROVED" : "REJECTED",
    };
  }

  // SIMPLE_MAJORITY: maioria dos votos válidos entre os presentes
  if (yesCount === noCount) {
    return {
      hasDeliberationQuorum: true,
      requiredYesVotes: noCount + 1,
      result: "TIED",
    };
  }

  return {
    hasDeliberationQuorum: true,
    requiredYesVotes: noCount + 1,
    result: yesCount > noCount ? "APPROVED" : "REJECTED",
  };
}

/**
 * RI Art. 33: Presidente só vota em Eleição da Mesa, Maioria Absoluta, 2/3 ou Desempate.
 */
export function canPresidentVote(params: {
  quorumType: QuorumKind;
  isBoardElection?: boolean;
  isTie?: boolean;
}): boolean {
  const { quorumType, isBoardElection = false, isTie = false } = params;
  if (isBoardElection || isTie) return true;
  return quorumType === "ABSOLUTE_MAJORITY" || quorumType === "TWO_THIRDS";
}

/**
 * Distância Haversine em metros para validação GPS do Plenário (camada 1 antifraude).
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

/**
 * Verifica se o IP real do cliente pertence à rede Wi-Fi autorizada do Plenário (CIDR IPv4 ou match exato IPv6).
 */
export function isIpInAllowedCidrs(ip: string, cidrs: string[]): boolean {
  const cleanIp = ip.trim().replace(/^::ffff:/, "");
  for (const entry of cidrs) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (!trimmed.includes("/")) {
      if (cleanIp === trimmed) return true;
      continue;
    }
    const [network, prefixStr] = trimmed.split("/");
    const prefix = Number(prefixStr);
    if (cleanIp === network && (prefix === 32 || prefix === 128)) {
      return true;
    }
    const ipInt = ipv4ToInt(cleanIp);
    const netInt = ipv4ToInt(network);
    if (ipInt !== null && netInt !== null && Number.isInteger(prefix) && prefix >= 0 && prefix <= 32) {
      const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
      if ((ipInt & mask) === (netInt & mask)) {
        return true;
      }
    }
  }
  return false;
}

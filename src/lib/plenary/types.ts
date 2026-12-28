import type {
  AgendaDiscussionType,
  AgendaVotingStatus,
  AttendanceStatus,
  BoardRole,
  CheckinMethod,
  CommitteeOpinionResult,
  CommitteeReviewStatus,
  PlenaryVoteChoice,
  PropositionType,
  QuorumType,
  SessionPhase,
  SessionStatus,
  SessionType,
  SpeechStatus,
  TramitationRegime,
  TvDisplayMode,
  VoteOrigin,
  VotingResult,
} from "@prisma/client";

export interface TribuneSpeechOption {
  key: string;
  label: string;
  minutes: number;
  baseSeconds: number;
  leaderSeconds: number;
}

export interface TribuneStateSnapshot {
  activeSpeechLogId: string | null;
  speakerId: string | null;
  speakerName: string | null;
  speakerParty: string | null;
  speakerPhotoUrl: string | null;
  isPartyLeader: boolean;
  speechType: string | null;
  leaderBonusApplied: boolean;
  durationSeconds: number;
  allocatedSeconds: number;
  remainingSeconds: number;
  usedSecondsLive: number;
  extraSeconds: number;
  isOvertime: boolean;
  running: boolean;
  startedAt: string | null;
}

export interface SpeechQueueItemSnapshot {
  id: string;
  councilorId: string;
  parliamentaryName: string;
  party: string;
  isPartyLeader: boolean;
  speechType: string;
  queueOrder: number;
  status: SpeechStatus;
  createdAt: string;
}

export interface SpeechHistoryItemSnapshot {
  id: string;
  councilorId: string;
  parliamentaryName: string;
  party: string;
  speechType: string;
  status: SpeechStatus;
  allocatedSeconds: number;
  usedSeconds: number;
  extraSeconds: number;
  startedAt: string | null;
  endedAt: string | null;
}

export interface TvCouncilorSlot {
  councilorId: string;
  parliamentaryName: string;
  party: string;
  photoUrl: string | null;
  boardRole: BoardRole;
  isPartyLeader: boolean;
  attendanceStatus: AttendanceStatus;
  checkinMethod: CheckinMethod | null;
  vote: PlenaryVoteChoice | null;
  isPresidentCastingVote: boolean;
  rectificationCount: number;
  isSpeakingNow: boolean;
  totalSpeechSeconds: number;
  speechesCount: number;
  isInSpeechQueue: boolean;
}

export interface TvAgendaItemSnapshot {
  id: string;
  orderIndex: number;
  turnNumber: number;
  discussionType: AgendaDiscussionType;
  quorumType: QuorumType;
  votingStatus: AgendaVotingStatus;
  result: VotingResult | null;
  yesCount: number;
  noCount: number;
  abstainCount: number;
  absentCount: number;
  impededCount: number;
  presidentVoted: boolean;
  votingOpenedAt: string | null;
  votingClosedAt: string | null;
  proclaimedAt: string | null;
  requiredYesVotes: number;
  presidentCanVoteNow: boolean;
  isTieBreakPending: boolean;
  proposition: {
    id: string;
    protocolNumber: string;
    number: number;
    year: number;
    type: PropositionType;
    authorName: string;
    summary: string;
    regime: TramitationRegime;
    requiredTurns: number;
    completedTurns: number;
  };
  amendment: {
    id: string;
    number: number;
    type: string;
    summary: string;
  } | null;
}

export interface PublicTvSnapshot {
  generatedAt: string;
  chamber: {
    id: string;
    slug: string;
    name: string;
    officialName: string;
    municipality: string;
    state: string;
    logoUrl: string | null;
    youtubeChannelUrl: string | null;
  };
  config: {
    councilorsCount: number;
    openingQuorumMin: number;
    deliberationQuorumMin: number;
    qrRotationSeconds: number;
    leaderBonusFraction: number;
    tribuneSpeechOptions: TribuneSpeechOption[];
  };
  session: {
    id: string;
    number: number;
    year: number;
    type: SessionType;
    title: string;
    status: SessionStatus;
    currentPhase: SessionPhase;
    tvMode: TvDisplayMode;
    attendanceOpen: boolean;
    scheduledAt: string;
    startedAt: string | null;
    endedAt: string | null;
    activeAgendaItemId: string | null;
    youtubeStreamUrl: string | null;
    currentQrToken: string | null;
    currentQrShortCode: string | null;
    currentQrSvg: string | null;
    currentQrExpiresAt: string | null;
    tribune: TribuneStateSnapshot;
    updatedAt: string;
  } | null;
  quorum: {
    totalCouncilors: number;
    presentCount: number;
    absentCount: number;
    justifiedCount: number;
    impededCount: number;
    openingQuorumMin: number;
    deliberationQuorumMin: number;
    hasOpeningQuorum: boolean;
    hasDeliberationQuorum: boolean;
  };
  councilors: TvCouncilorSlot[];
  speechQueue: SpeechQueueItemSnapshot[];
  speechHistory: SpeechHistoryItemSnapshot[];
  activeAgendaItem: TvAgendaItemSnapshot | null;
  agendaSummary: Array<{
    id: string;
    orderIndex: number;
    protocolNumber: string;
    propositionType: PropositionType;
    summary: string;
    quorumType: QuorumType;
    turnNumber: number;
    votingStatus: AgendaVotingStatus;
    result: VotingResult | null;
  }>;
}

export interface MesaSnapshot extends PublicTvSnapshot {
  sessions: Array<{
    id: string;
    number: number;
    year: number;
    type: SessionType;
    title: string;
    status: SessionStatus;
    scheduledAt: string;
  }>;
  agendaItems: TvAgendaItemSnapshot[];
  regimentInfo: {
    plenaryLatitude: number;
    plenaryLongitude: number;
    plenaryRadiusMeters: number;
    plenaryWifiCidrs: string[];
  };
}

export interface VereadorAgendaDetail extends TvAgendaItemSnapshot {
  propositionFullText: string;
  committeeReviews: Array<{
    id: string;
    committeeCode: string;
    committeeName: string;
    status: CommitteeReviewStatus;
    opinionResult: CommitteeOpinionResult | null;
    opinionText: string | null;
    rapporteurName: string | null;
    deadlineAt: string;
  }>;
  amendments: Array<{
    id: string;
    number: number;
    type: string;
    summary: string;
    text: string;
    status: string;
    authorName: string;
  }>;
  myVote: {
    vote: PlenaryVoteChoice;
    isPresidentCastingVote: boolean;
    rectifiedFrom: PlenaryVoteChoice | null;
    rectificationCount: number;
    castVia: VoteOrigin;
    receiptHash: string;
    votedAt: string;
  } | null;
}

export interface VereadorCommitteeItem {
  committeeId: string;
  committeeCode: string;
  committeeName: string;
  memberRole: string;
  consecutiveAbsences: number;
  intercalatedAbsences: number;
  absenceAlertThresholdConsecutive: number;
  absenceAlertThresholdIntercalated: number;
  reviews: Array<{
    reviewId: string;
    propositionId: string;
    protocolNumber: string;
    propositionSummary: string;
    regime: TramitationRegime;
    status: CommitteeReviewStatus;
    opinionResult: CommitteeOpinionResult | null;
    deadlineAt: string;
    viewDeadlineAt: string | null;
    isRapporteur: boolean;
    rapporteurName: string | null;
  }>;
}

export interface VereadorSnapshot {
  generatedAt: string;
  chamber: PublicTvSnapshot["chamber"];
  config: PublicTvSnapshot["config"] & {
    plenaryRadiusMeters: number;
  };
  councilor: {
    id: string;
    parliamentaryName: string;
    party: string;
    boardRole: BoardRole;
    isPartyLeader: boolean;
  } | null;
  session: PublicTvSnapshot["session"];
  quorum: PublicTvSnapshot["quorum"];
  myAttendance: {
    status: AttendanceStatus;
    checkinMethod: CheckinMethod;
    gpsValid: boolean;
    wifiValid: boolean;
    qrValid: boolean;
    distanceMeters: number | null;
    justification: string | null;
    checkedInAt: string | null;
  } | null;
  activeAgendaItem: VereadorAgendaDetail | null;
  agendaItems: VereadorAgendaDetail[];
  myCommittees: VereadorCommitteeItem[];
  speechQueue: SpeechQueueItemSnapshot[];
  mySpeechQueueEntry: SpeechQueueItemSnapshot | null;
  myTotalSpeechSeconds: number;
  mySpeechesCount: number;
}

export const SESSION_PHASE_LABELS: Record<SessionPhase, string> = {
  PEQUENO_EXPEDIENTE: "Pequeno Expediente",
  GRANDE_EXPEDIENTE: "Grande Expediente",
  ORDEM_DO_DIA: "Ordem do Dia",
  CONSIDERACOES_FINAIS: "Considerações Finais",
};

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  SCHEDULED: "Agendada",
  OPEN: "Aberta",
  IN_EXPEDIENT: "No Expediente",
  IN_ORDER_OF_DAY: "Na Ordem do Dia",
  IN_FINAL_REMARKS: "Considerações Finais",
  SUSPENDED: "Suspensa",
  CLOSED: "Encerrada",
};

export const TV_MODE_LABELS: Record<TvDisplayMode, string> = {
  IDLE: "Institucional",
  QUORUM: "Quórum & Presença",
  DISCUSSION: "Discussão / Tribuna",
  VOTING: "Votação Nominal",
  RESULT: "Resultado Proclamado",
};

export const QUORUM_TYPE_LABELS: Record<QuorumType, string> = {
  SIMPLE_MAJORITY: "Maioria Simples",
  ABSOLUTE_MAJORITY: "Maioria Absoluta",
  TWO_THIRDS: "Dois Terços (2/3)",
};

export const VOTING_STATUS_LABELS: Record<AgendaVotingStatus, string> = {
  PENDING: "Aguardando",
  IN_DISCUSSION: "Em Discussão",
  VOTING_OPEN: "Votação Aberta",
  VOTING_CLOSED: "Votação Encerrada",
  PROCLAIMED: "Resultado Proclamado",
  POSTPONED: "Adiada",
  WITHDRAWN: "Retirada",
};

export const VOTING_RESULT_LABELS: Record<VotingResult, string> = {
  APPROVED: "APROVADO",
  REJECTED: "REJEITADO",
  TIED: "EMPATE",
  POSTPONED: "ADIADO",
};

export const VOTE_CHOICE_LABELS: Record<PlenaryVoteChoice, string> = {
  YES: "SIM",
  NO: "NÃO",
  ABSTAIN: "ABSTENÇÃO",
  IMPEDED: "IMPEDIDO",
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: "Presente",
  ABSENT: "Ausente",
  JUSTIFIED_ABSENCE: "Falta Justificada",
  IMPEDED: "Impedido (Art. 161)",
};

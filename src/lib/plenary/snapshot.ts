import { assertChamberId, prisma } from "@/lib/prisma";
import {
  canPresidentVote,
  getAbsoluteMajorityMin,
  getOpeningQuorumMin,
  getTwoThirdsMin,
} from "@/lib/regiment";
import { renderQrCodeSvg } from "@/lib/qrcode";
import { ensureSessionQrToken } from "./qr";
import { buildTribuneSnapshot, parseTribuneConfig } from "./tribune";
import type {
  MesaSnapshot,
  PublicTvSnapshot,
  SpeechHistoryItemSnapshot,
  SpeechQueueItemSnapshot,
  TvAgendaItemSnapshot,
  TvCouncilorSlot,
  VereadorAgendaDetail,
  VereadorCommitteeItem,
  VereadorSnapshot,
} from "./types";
import type { AttendanceStatus, BoardRole, PlenaryVoteChoice, QuorumType } from "@prisma/client";

const ACTIVE_SESSION_STATUSES = [
  "OPEN",
  "IN_EXPEDIENT",
  "IN_ORDER_OF_DAY",
  "IN_FINAL_REMARKS",
  "SUSPENDED",
] as const;

const BOARD_ROLE_ORDER: Record<BoardRole, number> = {
  PRESIDENT: 1,
  FIRST_VICE_PRESIDENT: 2,
  SECOND_VICE_PRESIDENT: 3,
  FIRST_SECRETARY: 4,
  SECOND_SECRETARY: 5,
  NONE: 6,
};

function getRequiredYesVotesForItem(params: {
  councilorsCount: number;
  quorumType: QuorumType;
  yesCount: number;
  noCount: number;
}): number {
  if (params.quorumType === "TWO_THIRDS") {
    return getTwoThirdsMin(params.councilorsCount);
  }
  if (params.quorumType === "ABSOLUTE_MAJORITY") {
    return getAbsoluteMajorityMin(params.councilorsCount);
  }
  return Math.max(1, params.noCount + 1);
}

/**
 * Seleciona a sessão legislativa alvo de uma Câmara:
 * 1) Se `sessionId` for informado, exige estritamente `chamberId`.
 * 2) Senão, prioriza sessão em andamento (`OPEN`/`IN_*`/`SUSPENDED`), depois próxima `SCHEDULED`, depois última `CLOSED`.
 */
export async function getActiveOrLatestSession(chamberIdInput: string, sessionId?: string | null) {
  const chamberId = assertChamberId(chamberIdInput);

  const includeConfig = {
    tribuneSpeaker: {
      select: {
        id: true,
        parliamentaryName: true,
        party: true,
        photoUrl: true,
        isPartyLeader: true,
      },
    },
  } as const;

  if (sessionId) {
    return prisma.legislativeSession.findFirst({
      where: { id: sessionId, chamberId },
      include: includeConfig,
    });
  }

  const active = await prisma.legislativeSession.findFirst({
    where: {
      chamberId,
      status: { in: [...ACTIVE_SESSION_STATUSES] },
    },
    orderBy: [{ startedAt: "desc" }, { scheduledAt: "desc" }],
    include: includeConfig,
  });
  if (active) return active;

  const scheduled = await prisma.legislativeSession.findFirst({
    where: {
      chamberId,
      status: "SCHEDULED",
    },
    orderBy: [{ scheduledAt: "asc" }],
    include: includeConfig,
  });
  if (scheduled) return scheduled;

  return prisma.legislativeSession.findFirst({
    where: { chamberId },
    orderBy: [{ scheduledAt: "desc" }, { createdAt: "desc" }],
    include: includeConfig,
  });
}

function computeQuorumMetrics(params: {
  councilors: Array<{ id: string }>;
  attendanceMap: Map<string, { status: AttendanceStatus }>;
  votesMap: Map<string, { vote: PlenaryVoteChoice }>;
  councilorsCount: number;
  openingQuorumMin: number;
}) {
  const deliberationQuorumMin = getAbsoluteMajorityMin(params.councilorsCount);
  let presentCount = 0;
  let absentCount = 0;
  let justifiedCount = 0;
  let impededCount = 0;

  for (const c of params.councilors) {
    const attStatus = params.attendanceMap.get(c.id)?.status ?? "ABSENT";
    const voteChoice = params.votesMap.get(c.id)?.vote ?? null;
    const isImpeded = attStatus === "IMPEDED" || voteChoice === "IMPEDED";

    if (isImpeded) {
      presentCount += 1;
      impededCount += 1;
    } else if (attStatus === "PRESENT") {
      presentCount += 1;
    } else if (attStatus === "JUSTIFIED_ABSENCE") {
      justifiedCount += 1;
      absentCount += 1;
    } else {
      absentCount += 1;
    }
  }

  return {
    totalCouncilors: params.councilors.length,
    presentCount,
    absentCount,
    justifiedCount,
    impededCount,
    openingQuorumMin: params.openingQuorumMin,
    deliberationQuorumMin,
    hasOpeningQuorum: presentCount >= params.openingQuorumMin,
    hasDeliberationQuorum: presentCount >= deliberationQuorumMin,
  };
}

/**
 * Monta snapshot público sanitizado para Painel TV (`/painel-tv`, `/api/plenario/tv`, `/api/plenario/stream`).
 * NUNCA expõe `qrSecret`, IPs, coordenadas GPS, CPFs, e-mails ou hashes privados.
 */
export async function buildPublicTvSnapshot(
  chamberIdInput: string,
  options?: {
    sessionId?: string | null;
    rotateQr?: boolean;
    nowMs?: number;
  }
): Promise<PublicTvSnapshot | null> {
  const chamberId = assertChamberId(chamberIdInput);
  const nowMs = options?.nowMs ?? Date.now();

  const chamber = await prisma.chamber.findFirst({
    where: { id: chamberId, isActive: true },
    include: { regimentConfig: true },
  });
  if (!chamber) return null;

  const cfg = chamber.regimentConfig;
  const councilorsCount = cfg?.councilorsCount ?? 9;
  const openingQuorumMin = getOpeningQuorumMin({
    councilorsCount,
    quorumOpeningNumerator: cfg?.quorumOpeningNumerator ?? 1,
    quorumOpeningDenominator: cfg?.quorumOpeningDenominator ?? 3,
  });
  const deliberationQuorumMin = getAbsoluteMajorityMin(councilorsCount);
  const qrRotationSeconds = cfg?.qrRotationSeconds ?? 60;
  const tribuneCfg = parseTribuneConfig(cfg?.tribuneTimesJson);

  const [rawCouncilors, session] = await Promise.all([
    prisma.councilorProfile.findMany({
      where: { chamberId, isActive: true },
      orderBy: [{ parliamentaryName: "asc" }],
      select: {
        id: true,
        parliamentaryName: true,
        party: true,
        photoUrl: true,
        boardRole: true,
        isPartyLeader: true,
      },
    }),
    getActiveOrLatestSession(chamberId, options?.sessionId),
  ]);

  const councilors = [...rawCouncilors].sort((a, b) => {
    const orderDiff = (BOARD_ROLE_ORDER[a.boardRole] ?? 9) - (BOARD_ROLE_ORDER[b.boardRole] ?? 9);
    if (orderDiff !== 0) return orderDiff;
    return a.parliamentaryName.localeCompare(b.parliamentaryName, "pt-BR");
  });

  if (!session) {
    return {
      generatedAt: new Date(nowMs).toISOString(),
      chamber: {
        id: chamber.id,
        slug: chamber.slug,
        name: chamber.name,
        officialName: chamber.officialName,
        municipality: chamber.municipality,
        state: chamber.state,
        logoUrl: chamber.logoUrl,
        youtubeChannelUrl: chamber.youtubeChannelUrl,
      },
      config: {
        councilorsCount,
        openingQuorumMin,
        deliberationQuorumMin,
        qrRotationSeconds,
        leaderBonusFraction: tribuneCfg.leaderBonusFraction,
        tribuneSpeechOptions: tribuneCfg.options,
      },
      session: null,
      quorum: {
        totalCouncilors: councilors.length,
        presentCount: 0,
        absentCount: councilors.length,
        justifiedCount: 0,
        impededCount: 0,
        openingQuorumMin,
        deliberationQuorumMin,
        hasOpeningQuorum: false,
        hasDeliberationQuorum: false,
      },
      councilors: councilors.map((c) => ({
        councilorId: c.id,
        parliamentaryName: c.parliamentaryName,
        party: c.party,
        photoUrl: c.photoUrl,
        boardRole: c.boardRole,
        isPartyLeader: c.isPartyLeader,
        attendanceStatus: "ABSENT",
        checkinMethod: null,
        vote: null,
        isPresidentCastingVote: false,
        rectificationCount: 0,
        isSpeakingNow: false,
        totalSpeechSeconds: 0,
        speechesCount: 0,
        isInSpeechQueue: false,
      })),
      speechQueue: [],
      speechHistory: [],
      activeAgendaItem: null,
      agendaSummary: [],
    };
  }

  // Rotaciona QR Code determinístico caso a lista de presença esteja aberta
  let qrToken: string | null = null;
  let qrShortCode: string | null = null;
  let qrSvg: string | null = null;
  let qrExpiresAt: string | null = null;

  if (session.attendanceOpen) {
    if (options?.rotateQr !== false) {
      const qrResult = await ensureSessionQrToken({
        chamberId,
        session,
        rotationSeconds: qrRotationSeconds,
        nowMs,
      });
      if (qrResult) {
        qrToken = qrResult.token;
        qrShortCode = qrResult.shortCode;
        qrSvg = qrResult.svg;
        qrExpiresAt = qrResult.expiresAt.toISOString();
      }
    } else if (session.currentQrCode) {
      qrToken = session.currentQrCode;
      qrShortCode = session.currentQrCode.split(":")[3] ?? session.currentQrCode;
      qrSvg = renderQrCodeSvg(session.currentQrCode, {
        size: 220,
        margin: 2,
        title: `QR Code de Presença — Código ${qrShortCode}`,
      });
      qrExpiresAt = session.currentQrExpiresAt
        ? session.currentQrExpiresAt.toISOString()
        : null;
    }
  }

  const [attendances, agendaItems, speechLogs] = await Promise.all([
    prisma.sessionAttendance.findMany({
      where: { chamberId, sessionId: session.id },
      select: {
        councilorId: true,
        status: true,
        checkinMethod: true,
      },
    }),
    prisma.sessionAgendaItem.findMany({
      where: { chamberId, sessionId: session.id },
      orderBy: [{ orderIndex: "asc" }],
      include: {
        proposition: {
          select: {
            id: true,
            protocolNumber: true,
            number: true,
            year: true,
            type: true,
            authorName: true,
            summary: true,
            regime: true,
            requiredTurns: true,
            completedTurns: true,
          },
        },
        amendment: {
          select: {
            id: true,
            number: true,
            type: true,
            summary: true,
          },
        },
        votes: {
          select: {
            councilorId: true,
            vote: true,
            isPresidentCastingVote: true,
            rectificationCount: true,
          },
        },
      },
    }),
    prisma.sessionSpeechLog.findMany({
      where: {
        chamberId,
        sessionId: session.id,
        status: { in: ["QUEUED", "SPEAKING", "COMPLETED"] },
      },
      orderBy: [{ queueOrder: "asc" }, { createdAt: "asc" }],
      include: {
        councilor: {
          select: {
            id: true,
            parliamentaryName: true,
            party: true,
            isPartyLeader: true,
          },
        },
      },
    }),
  ]);

  const activeRawItem =
    (session.activeAgendaItemId
      ? agendaItems.find((item) => item.id === session.activeAgendaItemId)
      : undefined) ??
    agendaItems.find((item) => item.votingStatus === "VOTING_OPEN") ??
    agendaItems.find(
      (item) => item.votingStatus === "VOTING_CLOSED" && item.result === "TIED"
    ) ??
    agendaItems.find((item) => item.votingStatus === "IN_DISCUSSION") ??
    agendaItems.find((item) => item.votingStatus === "PENDING") ??
    agendaItems[0] ??
    null;

  const attendanceMap = new Map(attendances.map((a) => [a.councilorId, a]));
  const activeVotesMap = new Map(
    (activeRawItem?.votes ?? []).map((v) => [v.councilorId, v])
  );

  const quorum = computeQuorumMetrics({
    councilors,
    attendanceMap,
    votesMap: activeVotesMap,
    councilorsCount,
    openingQuorumMin,
  });

  const activeSpeechLog =
    speechLogs.find(
      (l) => l.status === "SPEAKING" && l.councilorId === session.tribuneSpeakerId
    ) ??
    speechLogs.find((l) => l.status === "SPEAKING") ??
    null;

  const tribuneSnapshot = buildTribuneSnapshot(session, nowMs, activeSpeechLog);

  const speechQueue: SpeechQueueItemSnapshot[] = speechLogs
    .filter((l) => l.status === "QUEUED")
    .sort((a, b) => a.queueOrder - b.queueOrder || a.createdAt.getTime() - b.createdAt.getTime())
    .map((l) => ({
      id: l.id,
      councilorId: l.councilorId,
      parliamentaryName: l.councilor.parliamentaryName,
      party: l.councilor.party,
      isPartyLeader: l.councilor.isPartyLeader,
      speechType: l.speechType,
      queueOrder: l.queueOrder,
      status: l.status,
      createdAt: l.createdAt.toISOString(),
    }));

  const speechHistory: SpeechHistoryItemSnapshot[] = speechLogs
    .filter((l) => l.status === "COMPLETED")
    .sort(
      (a, b) =>
        (b.endedAt?.getTime() ?? b.updatedAt.getTime()) -
        (a.endedAt?.getTime() ?? a.updatedAt.getTime())
    )
    .slice(0, 30)
    .map((l) => ({
      id: l.id,
      councilorId: l.councilorId,
      parliamentaryName: l.councilor.parliamentaryName,
      party: l.councilor.party,
      speechType: l.speechType,
      status: l.status,
      allocatedSeconds: l.allocatedSeconds,
      usedSeconds: l.usedSeconds,
      extraSeconds: l.extraSeconds,
      startedAt: l.startedAt ? l.startedAt.toISOString() : null,
      endedAt: l.endedAt ? l.endedAt.toISOString() : null,
    }));

  const queuedCouncilorIds = new Set(speechQueue.map((q) => q.councilorId));
  const speechStatsByCouncilor = new Map<string, { totalSeconds: number; count: number }>();

  for (const log of speechLogs) {
    if (log.status === "COMPLETED") {
      const current = speechStatsByCouncilor.get(log.councilorId) ?? {
        totalSeconds: 0,
        count: 0,
      };
      current.totalSeconds += log.usedSeconds;
      current.count += 1;
      speechStatsByCouncilor.set(log.councilorId, current);
    } else if (log.status === "SPEAKING") {
      const current = speechStatsByCouncilor.get(log.councilorId) ?? {
        totalSeconds: 0,
        count: 0,
      };
      current.totalSeconds +=
        activeSpeechLog && log.id === activeSpeechLog.id
          ? tribuneSnapshot.usedSecondsLive
          : log.usedSeconds;
      current.count += 1;
      speechStatsByCouncilor.set(log.councilorId, current);
    }
  }

  const councilorSlots: TvCouncilorSlot[] = councilors.map((c) => {
    const att = attendanceMap.get(c.id);
    const v = activeVotesMap.get(c.id);
    const effectiveAttendanceStatus: AttendanceStatus =
      v?.vote === "IMPEDED" ? "IMPEDED" : (att?.status ?? "ABSENT");
    const speechStats = speechStatsByCouncilor.get(c.id);

    return {
      councilorId: c.id,
      parliamentaryName: c.parliamentaryName,
      party: c.party,
      photoUrl: c.photoUrl,
      boardRole: c.boardRole,
      isPartyLeader: c.isPartyLeader,
      attendanceStatus: effectiveAttendanceStatus,
      checkinMethod: att?.checkinMethod ?? null,
      vote: v?.vote ?? null,
      isPresidentCastingVote: v?.isPresidentCastingVote ?? false,
      rectificationCount: v?.rectificationCount ?? 0,
      isSpeakingNow: session.tribuneSpeakerId === c.id,
      totalSpeechSeconds: speechStats?.totalSeconds ?? 0,
      speechesCount: speechStats?.count ?? 0,
      isInSpeechQueue: queuedCouncilorIds.has(c.id),
    };
  });

  const buildAgendaSnapshot = (
    item: (typeof agendaItems)[number]
  ): TvAgendaItemSnapshot => {
    const isTieBreakPending =
      item.votingStatus === "VOTING_CLOSED" &&
      item.result === "TIED" &&
      !item.presidentVoted;
    const presidentCanVoteNow = canPresidentVote({
      quorumType: item.quorumType,
      isBoardElection: false,
      isTie: isTieBreakPending || item.result === "TIED",
    });

    // Contagens ao vivo quando votação está aberta ou fechada
    const liveYes =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "YES").length
        : item.yesCount;
    const liveNo =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "NO").length
        : item.noCount;
    const liveAbstain =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "ABSTAIN").length
        : item.abstainCount;
    const liveImpeded =
      item.votingStatus === "VOTING_OPEN"
        ? councilors.filter((c) => {
            const att = attendanceMap.get(c.id)?.status;
            const v = item.votes.find((x) => x.councilorId === c.id)?.vote;
            return att === "IMPEDED" || v === "IMPEDED";
          }).length
        : item.impededCount;
    const liveAbsent =
      item.votingStatus === "VOTING_OPEN" ? quorum.absentCount : item.absentCount;

    return {
      id: item.id,
      orderIndex: item.orderIndex,
      turnNumber: item.turnNumber,
      discussionType: item.discussionType,
      quorumType: item.quorumType,
      votingStatus: item.votingStatus,
      result: item.result,
      yesCount: liveYes,
      noCount: liveNo,
      abstainCount: liveAbstain,
      absentCount: liveAbsent,
      impededCount: liveImpeded,
      presidentVoted: item.presidentVoted,
      votingOpenedAt: item.votingOpenedAt ? item.votingOpenedAt.toISOString() : null,
      votingClosedAt: item.votingClosedAt ? item.votingClosedAt.toISOString() : null,
      proclaimedAt: item.proclaimedAt ? item.proclaimedAt.toISOString() : null,
      requiredYesVotes: getRequiredYesVotesForItem({
        councilorsCount,
        quorumType: item.quorumType,
        yesCount: liveYes,
        noCount: liveNo,
      }),
      presidentCanVoteNow,
      isTieBreakPending,
      proposition: item.proposition,
      amendment: item.amendment,
    };
  };

  const activeAgendaItem = activeRawItem ? buildAgendaSnapshot(activeRawItem) : null;

  return {
    generatedAt: new Date(nowMs).toISOString(),
    chamber: {
      id: chamber.id,
      slug: chamber.slug,
      name: chamber.name,
      officialName: chamber.officialName,
      municipality: chamber.municipality,
      state: chamber.state,
      logoUrl: chamber.logoUrl,
      youtubeChannelUrl: chamber.youtubeChannelUrl,
    },
    config: {
      councilorsCount,
      openingQuorumMin,
      deliberationQuorumMin,
      qrRotationSeconds,
      leaderBonusFraction: tribuneCfg.leaderBonusFraction,
      tribuneSpeechOptions: tribuneCfg.options,
    },
    session: {
      id: session.id,
      number: session.number,
      year: session.year,
      type: session.type,
      title: session.title,
      status: session.status,
      currentPhase: session.currentPhase,
      tvMode: session.tvMode,
      attendanceOpen: session.attendanceOpen,
      scheduledAt: session.scheduledAt.toISOString(),
      startedAt: session.startedAt ? session.startedAt.toISOString() : null,
      endedAt: session.endedAt ? session.endedAt.toISOString() : null,
      activeAgendaItemId: session.activeAgendaItemId,
      youtubeStreamUrl: session.youtubeStreamUrl,
      currentQrToken: qrToken,
      currentQrShortCode: qrShortCode,
      currentQrSvg: qrSvg,
      currentQrExpiresAt: qrExpiresAt,
      tribune: tribuneSnapshot,
      updatedAt: session.updatedAt.toISOString(),
    },
    quorum,
    councilors: councilorSlots,
    speechQueue,
    speechHistory,
    activeAgendaItem,
    agendaSummary: agendaItems.map((item) => ({
      id: item.id,
      orderIndex: item.orderIndex,
      protocolNumber: item.proposition.protocolNumber,
      propositionType: item.proposition.type,
      summary: item.proposition.summary,
      quorumType: item.quorumType,
      turnNumber: item.turnNumber,
      votingStatus: item.votingStatus,
      result: item.result,
    })),
  };
}

/**
 * Monta snapshot operacional para o Painel da Mesa Diretora (`/mesa`).
 */
export async function buildMesaSnapshot(
  chamberIdInput: string,
  sessionId?: string | null
): Promise<MesaSnapshot | null> {
  const chamberId = assertChamberId(chamberIdInput);
  const base = await buildPublicTvSnapshot(chamberId, { sessionId, rotateQr: true });
  if (!base) return null;

  const [chamberCfg, sessions, agendaItemsRaw] = await Promise.all([
    prisma.chamberRegimentConfig.findUnique({
      where: { chamberId },
      select: {
        plenaryLatitude: true,
        plenaryLongitude: true,
        plenaryRadiusMeters: true,
        plenaryWifiCidrs: true,
      },
    }),
    prisma.legislativeSession.findMany({
      where: { chamberId },
      orderBy: [{ scheduledAt: "desc" }, { number: "desc" }],
      take: 20,
      select: {
        id: true,
        number: true,
        year: true,
        type: true,
        title: true,
        status: true,
        scheduledAt: true,
      },
    }),
    base.session
      ? prisma.sessionAgendaItem.findMany({
          where: { chamberId, sessionId: base.session.id },
          orderBy: [{ orderIndex: "asc" }],
          include: {
            proposition: {
              select: {
                id: true,
                protocolNumber: true,
                number: true,
                year: true,
                type: true,
                authorName: true,
                summary: true,
                regime: true,
                requiredTurns: true,
                completedTurns: true,
              },
            },
            amendment: {
              select: {
                id: true,
                number: true,
                type: true,
                summary: true,
              },
            },
            votes: {
              select: {
                councilorId: true,
                vote: true,
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const agendaItems: TvAgendaItemSnapshot[] = agendaItemsRaw.map((item) => {
    const isTieBreakPending =
      item.votingStatus === "VOTING_CLOSED" &&
      item.result === "TIED" &&
      !item.presidentVoted;
    const liveYes =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "YES").length
        : item.yesCount;
    const liveNo =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "NO").length
        : item.noCount;
    const liveAbstain =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "ABSTAIN").length
        : item.abstainCount;
    const liveImpeded =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "IMPEDED").length
        : item.impededCount;

    return {
      id: item.id,
      orderIndex: item.orderIndex,
      turnNumber: item.turnNumber,
      discussionType: item.discussionType,
      quorumType: item.quorumType,
      votingStatus: item.votingStatus,
      result: item.result,
      yesCount: liveYes,
      noCount: liveNo,
      abstainCount: liveAbstain,
      absentCount: item.absentCount,
      impededCount: liveImpeded,
      presidentVoted: item.presidentVoted,
      votingOpenedAt: item.votingOpenedAt ? item.votingOpenedAt.toISOString() : null,
      votingClosedAt: item.votingClosedAt ? item.votingClosedAt.toISOString() : null,
      proclaimedAt: item.proclaimedAt ? item.proclaimedAt.toISOString() : null,
      requiredYesVotes: getRequiredYesVotesForItem({
        councilorsCount: base.config.councilorsCount,
        quorumType: item.quorumType,
        yesCount: liveYes,
        noCount: liveNo,
      }),
      presidentCanVoteNow: canPresidentVote({
        quorumType: item.quorumType,
        isBoardElection: false,
        isTie: isTieBreakPending || item.result === "TIED",
      }),
      isTieBreakPending,
      proposition: item.proposition,
      amendment: item.amendment,
    };
  });

  return {
    ...base,
    sessions: sessions.map((s) => ({
      ...s,
      scheduledAt: s.scheduledAt.toISOString(),
    })),
    agendaItems,
    regimentInfo: {
      plenaryLatitude: chamberCfg?.plenaryLatitude ?? 0,
      plenaryLongitude: chamberCfg?.plenaryLongitude ?? 0,
      plenaryRadiusMeters: chamberCfg?.plenaryRadiusMeters ?? 150,
      plenaryWifiCidrs: chamberCfg?.plenaryWifiCidrs ?? [],
    },
  };
}

/**
 * Monta snapshot leve para o App PWA do Vereador (`/vereador`),
 * incluindo Minhas Comissões, Ordem do Dia detalhada, Presença Antifraude e Votação em 2 Toques.
 */
export async function buildVereadorSnapshot(
  chamberIdInput: string,
  councilorId: string | null,
  sessionId?: string | null
): Promise<VereadorSnapshot | null> {
  const chamberId = assertChamberId(chamberIdInput);
  const base = await buildPublicTvSnapshot(chamberId, { sessionId, rotateQr: false });
  if (!base) return null;

  const [chamberCfg, councilor] = await Promise.all([
    prisma.chamberRegimentConfig.findUnique({
      where: { chamberId },
      select: {
        plenaryRadiusMeters: true,
        committeeAbsenceDismissalConsecutive: true,
        committeeAbsenceDismissalIntercalated: true,
      },
    }),
    councilorId
      ? prisma.councilorProfile.findFirst({
          where: { id: councilorId, chamberId, isActive: true },
          select: {
            id: true,
            parliamentaryName: true,
            party: true,
            boardRole: true,
            isPartyLeader: true,
          },
        })
      : Promise.resolve(null),
  ]);

  // Não vaza token QR completo para o vereador que ainda não escaneou; apenas indica se está aberta
  const sanitizedSession = base.session
    ? {
        ...base.session,
        currentQrToken: null,
        currentQrShortCode: null,
        currentQrSvg: null,
      }
    : null;

  const [myAttendanceRow, agendaItemsRaw, committeeMemberships] = await Promise.all([
    base.session && councilor
      ? prisma.sessionAttendance.findFirst({
          where: {
            chamberId,
            sessionId: base.session.id,
            councilorId: councilor.id,
          },
        })
      : Promise.resolve(null),
    base.session
      ? prisma.sessionAgendaItem.findMany({
          where: { chamberId, sessionId: base.session.id },
          orderBy: [{ orderIndex: "asc" }],
          include: {
            proposition: {
              include: {
                committeeReviews: {
                  orderBy: { committee: { orderIndex: "asc" } },
                  include: {
                    committee: { select: { code: true, name: true } },
                    rapporteur: { select: { parliamentaryName: true } },
                  },
                },
                amendments: {
                  orderBy: { number: "asc" },
                  include: {
                    authorCouncilor: { select: { parliamentaryName: true } },
                  },
                },
              },
            },
            amendment: {
              select: {
                id: true,
                number: true,
                type: true,
                summary: true,
              },
            },
            votes: true,
          },
        })
      : Promise.resolve([]),
    councilor
      ? prisma.committeeMember.findMany({
          where: { chamberId, councilorId: councilor.id, isActive: true },
          include: {
            committee: {
              include: {
                reviews: {
                  where: {
                    chamberId,
                    status: { in: ["PENDING", "IN_ANALYSIS", "VIEW_REQUESTED", "OVERDUE"] },
                  },
                  orderBy: { deadlineAt: "asc" },
                  include: {
                    proposition: {
                      select: {
                        id: true,
                        protocolNumber: true,
                        summary: true,
                        regime: true,
                      },
                    },
                    rapporteur: { select: { parliamentaryName: true } },
                  },
                },
              },
            },
          },
          orderBy: { committee: { orderIndex: "asc" } },
        })
      : Promise.resolve([]),
  ]);

  const agendaDetails: VereadorAgendaDetail[] = agendaItemsRaw.map((item) => {
    const myVoteRow = councilor
      ? item.votes.find((v) => v.councilorId === councilor.id) ?? null
      : null;
    const isTieBreakPending =
      item.votingStatus === "VOTING_CLOSED" &&
      item.result === "TIED" &&
      !item.presidentVoted;
    const liveYes =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "YES").length
        : item.yesCount;
    const liveNo =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "NO").length
        : item.noCount;
    const liveAbstain =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "ABSTAIN").length
        : item.abstainCount;
    const liveImpeded =
      item.votingStatus === "VOTING_OPEN"
        ? item.votes.filter((v) => v.vote === "IMPEDED").length
        : item.impededCount;

    return {
      id: item.id,
      orderIndex: item.orderIndex,
      turnNumber: item.turnNumber,
      discussionType: item.discussionType,
      quorumType: item.quorumType,
      votingStatus: item.votingStatus,
      result: item.result,
      yesCount: liveYes,
      noCount: liveNo,
      abstainCount: liveAbstain,
      absentCount: item.absentCount,
      impededCount: liveImpeded,
      presidentVoted: item.presidentVoted,
      votingOpenedAt: item.votingOpenedAt ? item.votingOpenedAt.toISOString() : null,
      votingClosedAt: item.votingClosedAt ? item.votingClosedAt.toISOString() : null,
      proclaimedAt: item.proclaimedAt ? item.proclaimedAt.toISOString() : null,
      requiredYesVotes: getRequiredYesVotesForItem({
        councilorsCount: base.config.councilorsCount,
        quorumType: item.quorumType,
        yesCount: liveYes,
        noCount: liveNo,
      }),
      presidentCanVoteNow: canPresidentVote({
        quorumType: item.quorumType,
        isBoardElection: false,
        isTie: isTieBreakPending || item.result === "TIED",
      }),
      isTieBreakPending,
      proposition: {
        id: item.proposition.id,
        protocolNumber: item.proposition.protocolNumber,
        number: item.proposition.number,
        year: item.proposition.year,
        type: item.proposition.type,
        authorName: item.proposition.authorName,
        summary: item.proposition.summary,
        regime: item.proposition.regime,
        requiredTurns: item.proposition.requiredTurns,
        completedTurns: item.proposition.completedTurns,
      },
      amendment: item.amendment,
      propositionFullText: item.proposition.fullText,
      committeeReviews: item.proposition.committeeReviews.map((r) => ({
        id: r.id,
        committeeCode: r.committee.code,
        committeeName: r.committee.name,
        status: r.status,
        opinionResult: r.opinionResult,
        opinionText: r.opinionText,
        rapporteurName: r.rapporteur?.parliamentaryName ?? null,
        deadlineAt: r.deadlineAt.toISOString(),
      })),
      amendments: item.proposition.amendments.map((a) => ({
        id: a.id,
        number: a.number,
        type: a.type,
        summary: a.summary,
        text: a.text,
        status: a.status,
        authorName: a.authorCouncilor.parliamentaryName,
      })),
      myVote: myVoteRow
        ? {
            vote: myVoteRow.vote,
            isPresidentCastingVote: myVoteRow.isPresidentCastingVote,
            rectifiedFrom: myVoteRow.rectifiedFrom,
            rectificationCount: myVoteRow.rectificationCount,
            castVia: myVoteRow.castVia,
            receiptHash: myVoteRow.receiptHash,
            votedAt: myVoteRow.votedAt.toISOString(),
          }
        : null,
    };
  });

  const activeAgendaItem =
    (base.activeAgendaItem
      ? agendaDetails.find((a) => a.id === base.activeAgendaItem?.id)
      : undefined) ??
    agendaDetails[0] ??
    null;

  const myCommittees: VereadorCommitteeItem[] = committeeMemberships.map((m) => ({
    committeeId: m.committee.id,
    committeeCode: m.committee.code,
    committeeName: m.committee.name,
    memberRole: m.role,
    consecutiveAbsences: m.consecutiveAbsences,
    intercalatedAbsences: m.intercalatedAbsences,
    absenceAlertThresholdConsecutive: chamberCfg?.committeeAbsenceDismissalConsecutive ?? 3,
    absenceAlertThresholdIntercalated: chamberCfg?.committeeAbsenceDismissalIntercalated ?? 5,
    reviews: m.committee.reviews.map((r) => ({
      reviewId: r.id,
      propositionId: r.proposition.id,
      protocolNumber: r.proposition.protocolNumber,
      propositionSummary: r.proposition.summary,
      regime: r.proposition.regime,
      status: r.status,
      opinionResult: r.opinionResult,
      deadlineAt: r.deadlineAt.toISOString(),
      viewDeadlineAt: r.viewDeadlineAt ? r.viewDeadlineAt.toISOString() : null,
      isRapporteur: r.rapporteurId === councilor?.id,
      rapporteurName: r.rapporteur?.parliamentaryName ?? null,
    })),
  }));

  return {
    generatedAt: base.generatedAt,
    chamber: base.chamber,
    config: {
      ...base.config,
      plenaryRadiusMeters: chamberCfg?.plenaryRadiusMeters ?? 150,
    },
    councilor,
    session: sanitizedSession,
    quorum: base.quorum,
    myAttendance: myAttendanceRow
      ? {
          status: myAttendanceRow.status,
          checkinMethod: myAttendanceRow.checkinMethod,
          gpsValid: myAttendanceRow.gpsValid,
          wifiValid: myAttendanceRow.wifiValid,
          qrValid: myAttendanceRow.qrValid,
          distanceMeters: myAttendanceRow.distanceMeters,
          justification: myAttendanceRow.justification,
          checkedInAt: myAttendanceRow.checkedInAt
            ? myAttendanceRow.checkedInAt.toISOString()
            : null,
        }
      : null,
    activeAgendaItem,
    agendaItems: agendaDetails,
    myCommittees,
    speechQueue: base.speechQueue,
    mySpeechQueueEntry: councilor
      ? (base.speechQueue.find((q) => q.councilorId === councilor.id) ?? null)
      : null,
    myTotalSpeechSeconds: councilor
      ? (base.councilors.find((c) => c.councilorId === councilor.id)?.totalSpeechSeconds ?? 0)
      : 0,
    mySpeechesCount: councilor
      ? (base.councilors.find((c) => c.councilorId === councilor.id)?.speechesCount ?? 0)
      : 0,
  };
}

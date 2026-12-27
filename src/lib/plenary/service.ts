import crypto from "crypto";
import { assertChamberId, prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/audit";
import { publishPlenaryEvent, verifyPlenaryQrToken } from "@/lib/plenary-realtime";
import {
  calculateVotingOutcome,
  canPresidentVote,
  getAbsoluteMajorityMin,
  getOpeningQuorumMin,
  haversineDistanceMeters,
  isIpInAllowedCidrs,
} from "@/lib/regiment";
import { ensureSessionQrToken } from "./qr";
import {
  computeLiveTribuneRemainingSeconds,
  computeRunningSegmentElapsedSeconds,
  computeTribuneSeconds,
  parseTribuneConfig,
  resolveTribuneSpeechOption,
} from "./tribune";
import type {
  AttendanceStatus,
  PlenaryVoteChoice,
  PropositionStatus,
  SessionPhase,
  TvDisplayMode,
  UserRole,
  VotingResult,
} from "@prisma/client";

export class PlenaryActionError extends Error {
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export interface ActorContext {
  chamberId: string;
  userId: string;
  userRole: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function buildVoteReceiptHash(params: {
  agendaItemId: string;
  councilorId: string;
  vote: PlenaryVoteChoice;
  nowIso: string;
}): string {
  return crypto
    .createHash("sha256")
    .update(`${params.agendaItemId}:${params.councilorId}:${params.vote}:${params.nowIso}`)
    .digest("hex");
}

async function getChamberConfigOrThrow(chamberId: string) {
  const chamber = await prisma.chamber.findFirst({
    where: { id: chamberId, isActive: true },
    include: { regimentConfig: true },
  });
  if (!chamber || !chamber.regimentConfig) {
    throw new PlenaryActionError(404, "Câmara Municipal ou configuração regimental não encontrada.");
  }
  return { chamber, config: chamber.regimentConfig };
}

/**
 * Check-in antifraude em 3 camadas (GPS + Wi-Fi CIDR + QR Code HMAC rotativo com tolerância de 15s).
 */
export async function submitCouncilorCheckin(params: {
  actor: ActorContext;
  councilorId: string;
  sessionId: string;
  latitude: number;
  longitude: number;
  qrToken: string;
  nowMs?: number;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [{ config }, councilor, session] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.councilorProfile.findFirst({
      where: { id: params.councilorId, chamberId, isActive: true },
    }),
    prisma.legislativeSession.findFirst({
      where: { id: params.sessionId, chamberId },
    }),
  ]);

  if (!councilor) {
    throw new PlenaryActionError(403, "Perfil de vereador não encontrado ou inativo nesta Câmara.");
  }
  if (!session) {
    throw new PlenaryActionError(404, "Sessão legislativa não encontrada nesta Câmara.");
  }
  if (session.status === "CLOSED") {
    throw new PlenaryActionError(409, "Sessão já encerrada; check-in bloqueado.");
  }
  if (!session.attendanceOpen) {
    throw new PlenaryActionError(409, "Lista de presença ainda não foi aberta pela Mesa Diretora.");
  }

  const distanceMeters = haversineDistanceMeters(
    params.latitude,
    params.longitude,
    config.plenaryLatitude,
    config.plenaryLongitude
  );
  const gpsValid = distanceMeters <= config.plenaryRadiusMeters;

  const clientIp = params.actor.ipAddress ?? "";
  const wifiValid = isIpInAllowedCidrs(clientIp, config.plenaryWifiCidrs);

  const qrCheck = verifyPlenaryQrToken({
    sessionId: session.id,
    qrSecret: session.qrSecret ?? "",
    tokenOrCode: params.qrToken,
    rotationSeconds: config.qrRotationSeconds,
    nowMs,
  });
  const qrValid = qrCheck.valid;

  if (!gpsValid || !wifiValid || !qrValid) {
    const failedLayers: string[] = [];
    if (!gpsValid) {
      failedLayers.push(
        `GPS fora do raio do Plenário (${distanceMeters}m > ${config.plenaryRadiusMeters}m)`
      );
    }
    if (!wifiValid) {
      failedLayers.push(`Rede Wi-Fi não autorizada (IP ${clientIp || "desconhecido"})`);
    }
    if (!qrValid) {
      failedLayers.push("QR Code / código curto inválido ou expirado");
    }

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_CHECKIN_REJECTED",
      entityType: "SessionAttendance",
      entityId: `${session.id}:${councilor.id}`,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: {
        sessionId: session.id,
        councilorId: councilor.id,
        gpsValid,
        distanceMeters,
        wifiValid,
        qrValid,
        failedLayers,
      },
    });

    throw new PlenaryActionError(403, `Check-in antifraude recusado: ${failedLayers.join("; ")}.`, {
      gpsValid,
      wifiValid,
      qrValid,
      distanceMeters,
      failedLayers,
    });
  }

  const attendance = await prisma.$transaction(async (tx) => {
    const record = await tx.sessionAttendance.upsert({
      where: {
        sessionId_councilorId: {
          sessionId: session.id,
          councilorId: councilor.id,
        },
      },
      update: {
        status: "PRESENT",
        checkinMethod: "PWA_FULL_VERIFIED",
        latitude: params.latitude,
        longitude: params.longitude,
        distanceMeters,
        gpsValid: true,
        ipAddress: clientIp,
        wifiValid: true,
        qrTokenUsed: params.qrToken.trim(),
        qrValid: true,
        checkedInAt: now,
        recordedByUserId: params.actor.userId,
      },
      create: {
        chamberId,
        sessionId: session.id,
        councilorId: councilor.id,
        status: "PRESENT",
        checkinMethod: "PWA_FULL_VERIFIED",
        latitude: params.latitude,
        longitude: params.longitude,
        distanceMeters,
        gpsValid: true,
        ipAddress: clientIp,
        wifiValid: true,
        qrTokenUsed: params.qrToken.trim(),
        qrValid: true,
        checkedInAt: now,
        recordedByUserId: params.actor.userId,
      },
    });

    await tx.legislativeSession.updateMany({
      where: { id: session.id, chamberId },
      data: { updatedAt: now },
    });

    return record;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_CHECKIN_SUCCESS",
    entityType: "SessionAttendance",
    entityId: attendance.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      sessionId: session.id,
      councilorId: councilor.id,
      distanceMeters,
      usedGraceWindow: qrCheck.usedGraceWindow,
      matchedBucket: qrCheck.matchedBucket,
    },
  });

  publishPlenaryEvent({
    type: "ATTENDANCE_UPDATED",
    chamberId,
    sessionId: session.id,
    payload: {
      councilorId: councilor.id,
      status: "PRESENT",
      method: "PWA_FULL_VERIFIED",
    },
  });

  return { attendance, distanceMeters, usedGraceWindow: qrCheck.usedGraceWindow };
}

/**
 * Registro de presença/impedimento em contingência pela Mesa Diretora (`BOARD_CONTINGENCY`).
 * Exige justificativa escrita obrigatória e grava AuditLog imutável.
 */
export async function recordBoardContingencyAttendance(params: {
  actor: ActorContext;
  sessionId: string;
  councilorId: string;
  status: AttendanceStatus;
  justification: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const justification = params.justification.trim();
  if (justification.length < 5) {
    throw new PlenaryActionError(
      400,
      "Justificativa escrita obrigatória (mínimo 5 caracteres) para contingência da Mesa Diretora."
    );
  }

  const [session, councilor] = await Promise.all([
    prisma.legislativeSession.findFirst({ where: { id: params.sessionId, chamberId } }),
    prisma.councilorProfile.findFirst({
      where: { id: params.councilorId, chamberId, isActive: true },
    }),
  ]);
  if (!session) {
    throw new PlenaryActionError(404, "Sessão legislativa não encontrada nesta Câmara.");
  }
  if (!councilor) {
    throw new PlenaryActionError(404, "Vereador(a) não encontrado(a) nesta Câmara.");
  }

  const now = new Date();
  const isPresentOrImpeded = params.status === "PRESENT" || params.status === "IMPEDED";

  const attendance = await prisma.$transaction(async (tx) => {
    const record = await tx.sessionAttendance.upsert({
      where: {
        sessionId_councilorId: {
          sessionId: session.id,
          councilorId: councilor.id,
        },
      },
      update: {
        status: params.status,
        checkinMethod: "BOARD_CONTINGENCY",
        justification,
        checkedInAt: isPresentOrImpeded ? now : null,
        recordedByUserId: params.actor.userId,
      },
      create: {
        chamberId,
        sessionId: session.id,
        councilorId: councilor.id,
        status: params.status,
        checkinMethod: "BOARD_CONTINGENCY",
        justification,
        checkedInAt: isPresentOrImpeded ? now : null,
        recordedByUserId: params.actor.userId,
      },
    });

    await tx.legislativeSession.updateMany({
      where: { id: session.id, chamberId },
      data: { updatedAt: now },
    });

    return record;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "BOARD_CONTINGENCY_ATTENDANCE",
    entityType: "SessionAttendance",
    entityId: attendance.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      sessionId: session.id,
      councilorId: councilor.id,
      status: params.status,
      justification,
    },
  });

  publishPlenaryEvent({
    type: "ATTENDANCE_UPDATED",
    chamberId,
    sessionId: session.id,
    payload: {
      councilorId: councilor.id,
      status: params.status,
      method: "BOARD_CONTINGENCY",
    },
  });

  return attendance;
}

/**
 * Ciclo de vida da sessão na Mesa Diretora: abrir sessão (quórum 1/3), mudar fase,
 * abrir/fechar lista de presença (com QR HMAC), alterar modo da TV e encerrar sessão.
 */
export async function manageSessionLifecycle(params: {
  actor: ActorContext;
  sessionId: string;
  action: "open" | "set_phase" | "toggle_attendance" | "set_tv_mode" | "close";
  phase?: SessionPhase;
  attendanceOpen?: boolean;
  tvMode?: TvDisplayMode;
  activeAgendaItemId?: string | null;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const [{ config }, session] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.legislativeSession.findFirst({ where: { id: params.sessionId, chamberId } }),
  ]);

  if (!session) {
    throw new PlenaryActionError(404, "Sessão legislativa não encontrada nesta Câmara.");
  }

  const now = new Date();

  if (params.action === "open") {
    if (session.status === "CLOSED") {
      throw new PlenaryActionError(409, "Não é possível reabrir uma sessão já encerrada.");
    }
    const presentCount = await prisma.sessionAttendance.count({
      where: {
        chamberId,
        sessionId: session.id,
        status: { in: ["PRESENT", "IMPEDED"] },
      },
    });
    const openingMin = getOpeningQuorumMin(config);
    if (presentCount < openingMin) {
      throw new PlenaryActionError(
        409,
        `Quórum mínimo de abertura não atingido (${presentCount}/${openingMin} vereadores — RI Art. 126).`,
        { presentCount, openingMin }
      );
    }

    const updated = await prisma.legislativeSession.update({
      where: { id: session.id },
      data: {
        status: "OPEN",
        startedAt: session.startedAt ?? now,
        tvMode: session.tvMode === "IDLE" ? "QUORUM" : session.tvMode,
      },
    });

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_SESSION_OPENED",
      entityType: "LegislativeSession",
      entityId: session.id,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: { presentCount, openingMin },
    });

    publishPlenaryEvent({
      type: "SESSION_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: { status: updated.status },
    });
    return updated;
  }

  if (params.action === "set_phase") {
    if (!params.phase) {
      throw new PlenaryActionError(400, "Informe a fase da sessão (`phase`).");
    }
    if (session.status === "CLOSED" || session.status === "SCHEDULED") {
      throw new PlenaryActionError(
        409,
        "A sessão precisa estar aberta para alterar a fase regimental."
      );
    }

    const nextStatus =
      params.phase === "ORDEM_DO_DIA"
        ? "IN_ORDER_OF_DAY"
        : params.phase === "CONSIDERACOES_FINAIS"
          ? "IN_FINAL_REMARKS"
          : "IN_EXPEDIENT";

    const updated = await prisma.legislativeSession.update({
      where: { id: session.id },
      data: {
        currentPhase: params.phase,
        status: nextStatus,
      },
    });

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_PHASE_CHANGED",
      entityType: "LegislativeSession",
      entityId: session.id,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: { fromPhase: session.currentPhase, toPhase: params.phase, status: nextStatus },
    });

    publishPlenaryEvent({
      type: "PHASE_CHANGED",
      chamberId,
      sessionId: session.id,
      payload: { currentPhase: params.phase, status: nextStatus },
    });
    return updated;
  }

  if (params.action === "toggle_attendance") {
    if (session.status === "CLOSED") {
      throw new PlenaryActionError(409, "Sessão encerrada; lista de presença não pode ser aberta.");
    }
    const nextOpen =
      typeof params.attendanceOpen === "boolean"
        ? params.attendanceOpen
        : !session.attendanceOpen;

    let updated = await prisma.legislativeSession.update({
      where: { id: session.id },
      data: {
        attendanceOpen: nextOpen,
        tvMode: nextOpen ? "QUORUM" : session.tvMode,
        ...(nextOpen
          ? {}
          : {
              currentQrCode: null,
              currentQrExpiresAt: null,
            }),
      },
    });

    if (nextOpen) {
      const qr = await ensureSessionQrToken({
        chamberId,
        session: updated,
        rotationSeconds: config.qrRotationSeconds,
        nowMs: now.getTime(),
      });
      if (qr) {
        updated = await prisma.legislativeSession.findUniqueOrThrow({
          where: { id: session.id },
        });
      }
    }

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: nextOpen ? "PLENARY_ATTENDANCE_OPENED" : "PLENARY_ATTENDANCE_CLOSED",
      entityType: "LegislativeSession",
      entityId: session.id,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: { attendanceOpen: nextOpen },
    });

    publishPlenaryEvent({
      type: "ATTENDANCE_LIST_TOGGLED",
      chamberId,
      sessionId: session.id,
      payload: { attendanceOpen: nextOpen },
    });
    return updated;
  }

  if (params.action === "set_tv_mode") {
    if (!params.tvMode) {
      throw new PlenaryActionError(400, "Informe o modo de exibição (`tvMode`).");
    }
    if (params.activeAgendaItemId) {
      const item = await prisma.sessionAgendaItem.findFirst({
        where: { id: params.activeAgendaItemId, chamberId, sessionId: session.id },
      });
      if (!item) {
        throw new PlenaryActionError(404, "Item da pauta não pertence a esta sessão.");
      }
    }

    const updated = await prisma.legislativeSession.update({
      where: { id: session.id },
      data: {
        tvMode: params.tvMode,
        ...(params.activeAgendaItemId !== undefined
          ? { activeAgendaItemId: params.activeAgendaItemId }
          : {}),
      },
    });

    publishPlenaryEvent({
      type: "TV_MODE_CHANGED",
      chamberId,
      sessionId: session.id,
      payload: { tvMode: params.tvMode, activeAgendaItemId: updated.activeAgendaItemId },
    });
    return updated;
  }

  // action === "close"
  const openVotingItem = await prisma.sessionAgendaItem.findFirst({
    where: { chamberId, sessionId: session.id, votingStatus: "VOTING_OPEN" },
  });
  if (openVotingItem) {
    throw new PlenaryActionError(
      409,
      "Encerre a votação em andamento antes de finalizar a sessão legislativa."
    );
  }

  const elapsedSegment = computeRunningSegmentElapsedSeconds({
    tribuneRunning: session.tribuneRunning,
    tribuneStartedAt: session.tribuneStartedAt,
    nowMs: now.getTime(),
  });

  const updated = await prisma.$transaction(async (tx) => {
    const activeSpeeches = await tx.sessionSpeechLog.findMany({
      where: { chamberId, sessionId: session.id, status: "SPEAKING" },
    });
    for (const log of activeSpeeches) {
      await tx.sessionSpeechLog.update({
        where: { id: log.id },
        data: {
          status: "COMPLETED",
          usedSeconds: Math.max(0, log.usedSeconds + elapsedSegment),
          endedAt: now,
        },
      });
    }

    await tx.sessionSpeechLog.updateMany({
      where: { chamberId, sessionId: session.id, status: "QUEUED" },
      data: {
        status: "CANCELLED",
        endedAt: now,
      },
    });

    return tx.legislativeSession.update({
      where: { id: session.id },
      data: {
        status: "CLOSED",
        endedAt: now,
        attendanceOpen: false,
        tribuneSpeakerId: null,
        tribuneSpeechType: null,
        tribuneLeaderBonusApplied: false,
        tribuneDurationSeconds: null,
        tribuneRemainingSeconds: 0,
        tribuneRunning: false,
        tribuneStartedAt: null,
        tvMode: "IDLE",
      },
    });
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_SESSION_CLOSED",
    entityType: "LegislativeSession",
    entityId: session.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
  });

  publishPlenaryEvent({
    type: "SESSION_CLOSED",
    chamberId,
    sessionId: session.id,
  });
  return updated;
}

/**
 * Cronômetro oficial da Tribuna (RI Art. 156 + Art. 82 com +1/3 automático para Líder Partidário),
 * controle de prorrogações, histórico real de fala por vereador (`SessionSpeechLog`) e fila de oradores.
 */
export async function manageTribuneTimer(params: {
  actor: ActorContext;
  sessionId: string;
  action:
    | "start"
    | "pause"
    | "resume"
    | "extend"
    | "stop"
    | "queue_add"
    | "queue_remove"
    | "queue_call_next";
  speakerId?: string;
  speechType?: string;
  customMinutes?: number;
  extraSeconds?: number;
  queueEntryId?: string;
  nowMs?: number;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);

  const [{ config }, session] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.legislativeSession.findFirst({ where: { id: params.sessionId, chamberId } }),
  ]);

  if (!session) {
    throw new PlenaryActionError(404, "Sessão legislativa não encontrada nesta Câmara.");
  }
  if (session.status === "CLOSED") {
    throw new PlenaryActionError(409, "Sessão já encerrada.");
  }

  const tribuneCfg = parseTribuneConfig(config.tribuneTimesJson);

  const startSpeechForSpeaker = async (startParams: {
    targetSpeakerId: string;
    speechTypeInput?: string;
    customMinutes?: number;
    promoteQueueEntryId?: string;
  }) => {
    const speaker = await prisma.councilorProfile.findFirst({
      where: { id: startParams.targetSpeakerId, chamberId, isActive: true },
    });
    if (!speaker) {
      throw new PlenaryActionError(404, "Vereador orador não encontrado nesta Câmara.");
    }

    let totalSeconds: number;
    let speechLabel: string;
    let leaderBonusApplied = false;

    if (
      typeof startParams.customMinutes === "number" &&
      Number.isFinite(startParams.customMinutes)
    ) {
      if (startParams.customMinutes < 1 || startParams.customMinutes > 60) {
        throw new PlenaryActionError(
          400,
          "O tempo personalizado da tribuna deve ficar entre 1 e 60 minutos."
        );
      }
      const matchedOpt = resolveTribuneSpeechOption(
        tribuneCfg.options,
        startParams.speechTypeInput
      );
      totalSeconds = Math.round(startParams.customMinutes * 60);
      speechLabel =
        matchedOpt?.label ??
        (startParams.speechTypeInput?.trim()
          ? startParams.speechTypeInput.trim()
          : `Pronunciamento (${startParams.customMinutes} min)`);
      leaderBonusApplied = false;
    } else {
      if (!startParams.speechTypeInput) {
        throw new PlenaryActionError(
          400,
          "Informe o tipo de fala (`speechType`) ou o tempo personalizado em minutos (`customMinutes`)."
        );
      }
      const option = resolveTribuneSpeechOption(
        tribuneCfg.options,
        startParams.speechTypeInput
      );
      if (!option) {
        throw new PlenaryActionError(
          400,
          `Tipo de fala inválido (${startParams.speechTypeInput}). Utilize os tempos configurados no Regimento.`
        );
      }
      totalSeconds = computeTribuneSeconds(
        option.baseSeconds,
        speaker.isPartyLeader,
        tribuneCfg.leaderBonusFraction
      );
      leaderBonusApplied = speaker.isPartyLeader;
      speechLabel = speaker.isPartyLeader
        ? `${option.label} (+1/3 Líder)`
        : option.label;
    }

    const elapsedPrevious = computeRunningSegmentElapsedSeconds({
      tribuneRunning: session.tribuneRunning,
      tribuneStartedAt: session.tribuneStartedAt,
      nowMs,
    });

    const { updatedSession, activeLog } = await prisma.$transaction(async (tx) => {
      // Encerra qualquer fala anterior ainda aberta gravando o tempo real utilizado
      const openSpeeches = await tx.sessionSpeechLog.findMany({
        where: { chamberId, sessionId: session.id, status: "SPEAKING" },
      });
      for (const prev of openSpeeches) {
        await tx.sessionSpeechLog.update({
          where: { id: prev.id },
          data: {
            status: "COMPLETED",
            usedSeconds: Math.max(0, prev.usedSeconds + elapsedPrevious),
            endedAt: now,
          },
        });
      }

      // Promove item da fila (se o orador estiver inscrito) ou cria novo registro de fala
      const existingQueued = startParams.promoteQueueEntryId
        ? await tx.sessionSpeechLog.findFirst({
            where: {
              id: startParams.promoteQueueEntryId,
              chamberId,
              sessionId: session.id,
              status: "QUEUED",
            },
          })
        : await tx.sessionSpeechLog.findFirst({
            where: {
              chamberId,
              sessionId: session.id,
              councilorId: speaker.id,
              status: "QUEUED",
            },
            orderBy: [{ queueOrder: "asc" }, { createdAt: "asc" }],
          });

      const speechLog = existingQueued
        ? await tx.sessionSpeechLog.update({
            where: { id: existingQueued.id },
            data: {
              speechType: speechLabel,
              status: "SPEAKING",
              allocatedSeconds: totalSeconds,
              usedSeconds: 0,
              extraSeconds: 0,
              startedAt: now,
              endedAt: null,
            },
          })
        : await tx.sessionSpeechLog.create({
            data: {
              chamberId,
              sessionId: session.id,
              councilorId: speaker.id,
              speechType: speechLabel,
              status: "SPEAKING",
              queueOrder: 0,
              allocatedSeconds: totalSeconds,
              usedSeconds: 0,
              extraSeconds: 0,
              startedAt: now,
            },
          });

      const updated = await tx.legislativeSession.update({
        where: { id: session.id },
        data: {
          tribuneSpeakerId: speaker.id,
          tribuneSpeechType: speechLabel,
          tribuneLeaderBonusApplied: leaderBonusApplied,
          tribuneDurationSeconds: totalSeconds,
          tribuneRemainingSeconds: totalSeconds,
          tribuneStartedAt: now,
          tribuneRunning: true,
          tvMode: session.tvMode === "VOTING" ? session.tvMode : "DISCUSSION",
        },
      });

      return { updatedSession: updated, activeLog: speechLog };
    });

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_TRIBUNE_STARTED",
      entityType: "SessionSpeechLog",
      entityId: activeLog.id,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: {
        sessionId: session.id,
        speakerId: speaker.id,
        speakerName: speaker.parliamentaryName,
        isPartyLeader: speaker.isPartyLeader,
        leaderBonusApplied,
        speechType: speechLabel,
        customMinutes: startParams.customMinutes ?? null,
        totalSeconds,
      },
    });

    publishPlenaryEvent({
      type: "TRIBUNE_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: {
        action: "start",
        speakerId: speaker.id,
        speechLogId: activeLog.id,
        totalSeconds,
      },
    });

    return updatedSession;
  };

  if (params.action === "start") {
    if (!params.speakerId) {
      throw new PlenaryActionError(400, "Informe o vereador orador (`speakerId`).");
    }
    return startSpeechForSpeaker({
      targetSpeakerId: params.speakerId,
      speechTypeInput: params.speechType,
      customMinutes: params.customMinutes,
    });
  }

  if (params.action === "pause") {
    const elapsedSegment = computeRunningSegmentElapsedSeconds({
      tribuneRunning: session.tribuneRunning,
      tribuneStartedAt: session.tribuneStartedAt,
      nowMs,
    });
    const remaining = computeLiveTribuneRemainingSeconds({
      tribuneRemainingSeconds: session.tribuneRemainingSeconds,
      tribuneDurationSeconds: session.tribuneDurationSeconds,
      tribuneRunning: session.tribuneRunning,
      tribuneStartedAt: session.tribuneStartedAt,
      nowMs,
    });

    const updated = await prisma.$transaction(async (tx) => {
      if (elapsedSegment > 0) {
        const activeLog = await tx.sessionSpeechLog.findFirst({
          where: { chamberId, sessionId: session.id, status: "SPEAKING" },
          orderBy: { startedAt: "desc" },
        });
        if (activeLog) {
          await tx.sessionSpeechLog.update({
            where: { id: activeLog.id },
            data: {
              usedSeconds: Math.max(0, activeLog.usedSeconds + elapsedSegment),
            },
          });
        }
      }

      return tx.legislativeSession.update({
        where: { id: session.id },
        data: {
          tribuneRemainingSeconds: remaining,
          tribuneStartedAt: null,
          tribuneRunning: false,
        },
      });
    });

    publishPlenaryEvent({
      type: "TRIBUNE_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: { action: "pause", remainingSeconds: remaining },
    });
    return updated;
  }

  if (params.action === "resume") {
    const remaining = session.tribuneRemainingSeconds ?? 0;
    if (remaining <= 0) {
      throw new PlenaryActionError(
        409,
        "Não há tempo restante na tribuna para retomar. Utilize a prorrogação (+1 min ou +2 min)."
      );
    }

    const updated = await prisma.legislativeSession.update({
      where: { id: session.id },
      data: {
        tribuneStartedAt: now,
        tribuneRunning: true,
      },
    });

    publishPlenaryEvent({
      type: "TRIBUNE_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: { action: "resume", remainingSeconds: remaining },
    });
    return updated;
  }

  if (params.action === "extend") {
    const extraSeconds = Math.round(params.extraSeconds ?? 60);
    if (!Number.isFinite(extraSeconds) || extraSeconds < 10 || extraSeconds > 1800) {
      throw new PlenaryActionError(
        400,
        "Informe um acréscimo válido entre 10 segundos e 30 minutos (`extraSeconds`)."
      );
    }
    if (!session.tribuneSpeakerId) {
      throw new PlenaryActionError(
        409,
        "Nenhum orador ativo na tribuna para receber prorrogação de tempo."
      );
    }

    const elapsedSegment = computeRunningSegmentElapsedSeconds({
      tribuneRunning: session.tribuneRunning,
      tribuneStartedAt: session.tribuneStartedAt,
      nowMs,
    });
    const liveRemainingBefore = computeLiveTribuneRemainingSeconds({
      tribuneRemainingSeconds: session.tribuneRemainingSeconds,
      tribuneDurationSeconds: session.tribuneDurationSeconds,
      tribuneRunning: session.tribuneRunning,
      tribuneStartedAt: session.tribuneStartedAt,
      nowMs,
    });
    const nextRemaining = liveRemainingBefore + extraSeconds;
    const nextDuration = (session.tribuneDurationSeconds ?? liveRemainingBefore) + extraSeconds;

    const { updatedSession, activeLogId } = await prisma.$transaction(async (tx) => {
      const activeLog = await tx.sessionSpeechLog.findFirst({
        where: { chamberId, sessionId: session.id, status: "SPEAKING" },
        orderBy: { startedAt: "desc" },
      });
      if (activeLog) {
        await tx.sessionSpeechLog.update({
          where: { id: activeLog.id },
          data: {
            allocatedSeconds: activeLog.allocatedSeconds + extraSeconds,
            extraSeconds: activeLog.extraSeconds + extraSeconds,
            usedSeconds: Math.max(0, activeLog.usedSeconds + elapsedSegment),
          },
        });
      }

      const updated = await tx.legislativeSession.update({
        where: { id: session.id },
        data: {
          tribuneDurationSeconds: nextDuration,
          tribuneRemainingSeconds: nextRemaining,
          tribuneStartedAt: session.tribuneRunning ? now : null,
          tribuneRunning: session.tribuneRunning,
        },
      });

      return { updatedSession: updated, activeLogId: activeLog?.id ?? session.id };
    });

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_TRIBUNE_EXTENDED",
      entityType: "SessionSpeechLog",
      entityId: activeLogId,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: {
        sessionId: session.id,
        speakerId: session.tribuneSpeakerId,
        extraSeconds,
        nextDuration,
        nextRemaining,
      },
    });

    publishPlenaryEvent({
      type: "TRIBUNE_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: {
        action: "extend",
        extraSeconds,
        remainingSeconds: nextRemaining,
        durationSeconds: nextDuration,
      },
    });
    return updatedSession;
  }

  if (params.action === "queue_add") {
    if (!params.speakerId) {
      throw new PlenaryActionError(400, "Informe o vereador (`speakerId`) para adicionar à fila.");
    }
    const speaker = await prisma.councilorProfile.findFirst({
      where: { id: params.speakerId, chamberId, isActive: true },
    });
    if (!speaker) {
      throw new PlenaryActionError(404, "Vereador(a) não encontrado(a) nesta Câmara.");
    }
    if (session.tribuneSpeakerId === speaker.id) {
      throw new PlenaryActionError(409, "Este vereador já está falando na tribuna neste momento.");
    }

    const existingQueued = await prisma.sessionSpeechLog.findFirst({
      where: {
        chamberId,
        sessionId: session.id,
        councilorId: speaker.id,
        status: "QUEUED",
      },
    });
    if (existingQueued) {
      throw new PlenaryActionError(409, "Este vereador já está inscrito na fila de oradores.");
    }

    const matchedOpt = resolveTribuneSpeechOption(tribuneCfg.options, params.speechType);
    const speechLabel =
      matchedOpt?.label ??
      (params.speechType?.trim() ? params.speechType.trim() : "Pronunciamento na Tribuna");

    const { entry, updatedSession } = await prisma.$transaction(async (tx) => {
      const lastQueued = await tx.sessionSpeechLog.findFirst({
        where: { chamberId, sessionId: session.id, status: "QUEUED" },
        orderBy: { queueOrder: "desc" },
        select: { queueOrder: true },
      });
      const nextOrder = (lastQueued?.queueOrder ?? 0) + 1;

      const created = await tx.sessionSpeechLog.create({
        data: {
          chamberId,
          sessionId: session.id,
          councilorId: speaker.id,
          speechType: speechLabel,
          status: "QUEUED",
          queueOrder: nextOrder,
          allocatedSeconds: 0,
          usedSeconds: 0,
          extraSeconds: 0,
        },
      });

      const updated = await tx.legislativeSession.update({
        where: { id: session.id },
        data: { updatedAt: now },
      });

      return { entry: created, updatedSession: updated };
    });

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_SPEECH_QUEUE_ADDED",
      entityType: "SessionSpeechLog",
      entityId: entry.id,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: {
        sessionId: session.id,
        councilorId: speaker.id,
        speechType: speechLabel,
        queueOrder: entry.queueOrder,
      },
    });

    publishPlenaryEvent({
      type: "SPEECH_QUEUE_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: { action: "queue_add", entryId: entry.id, councilorId: speaker.id },
    });

    return updatedSession;
  }

  if (params.action === "queue_remove") {
    if (!params.queueEntryId && !params.speakerId) {
      throw new PlenaryActionError(
        400,
        "Informe `queueEntryId` ou `speakerId` para remover da fila de oradores."
      );
    }

    const entry = await prisma.sessionSpeechLog.findFirst({
      where: {
        chamberId,
        sessionId: session.id,
        status: "QUEUED",
        ...(params.queueEntryId ? { id: params.queueEntryId } : { councilorId: params.speakerId }),
      },
    });
    if (!entry) {
      throw new PlenaryActionError(404, "Inscrição na fila de oradores não encontrada.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.sessionSpeechLog.update({
        where: { id: entry.id },
        data: { status: "CANCELLED", endedAt: now },
      });
      return tx.legislativeSession.update({
        where: { id: session.id },
        data: { updatedAt: now },
      });
    });

    await createAuditLog({
      chamberId,
      userId: params.actor.userId,
      userRole: params.actor.userRole,
      action: "PLENARY_SPEECH_QUEUE_REMOVED",
      entityType: "SessionSpeechLog",
      entityId: entry.id,
      ipAddress: params.actor.ipAddress,
      userAgent: params.actor.userAgent,
      payload: { sessionId: session.id, councilorId: entry.councilorId },
    });

    publishPlenaryEvent({
      type: "SPEECH_QUEUE_UPDATED",
      chamberId,
      sessionId: session.id,
      payload: { action: "queue_remove", entryId: entry.id },
    });

    return updated;
  }

  if (params.action === "queue_call_next") {
    const nextQueued = await prisma.sessionSpeechLog.findFirst({
      where: { chamberId, sessionId: session.id, status: "QUEUED" },
      orderBy: [{ queueOrder: "asc" }, { createdAt: "asc" }],
    });
    if (!nextQueued) {
      throw new PlenaryActionError(409, "Não há vereadores aguardando na fila de oradores.");
    }

    const resolvedFromQueued = resolveTribuneSpeechOption(
      tribuneCfg.options,
      nextQueued.speechType
    );
    const defaultOptKey =
      tribuneCfg.options.find((o) => o.key === "grandeExpedienteMin")?.key ??
      tribuneCfg.options[0]?.key ??
      "grandeExpedienteMin";

    return startSpeechForSpeaker({
      targetSpeakerId: nextQueued.councilorId,
      speechTypeInput: params.speechType ?? resolvedFromQueued?.key ?? defaultOptKey,
      customMinutes: params.customMinutes,
      promoteQueueEntryId: nextQueued.id,
    });
  }

  // action === "stop"
  const elapsedSegment = computeRunningSegmentElapsedSeconds({
    tribuneRunning: session.tribuneRunning,
    tribuneStartedAt: session.tribuneStartedAt,
    nowMs,
  });

  const { updatedSession, completedSummary } = await prisma.$transaction(async (tx) => {
    const openSpeeches = await tx.sessionSpeechLog.findMany({
      where: { chamberId, sessionId: session.id, status: "SPEAKING" },
    });
    const completed: Array<{ id: string; councilorId: string; usedSeconds: number }> = [];
    for (const log of openSpeeches) {
      const finalUsedSeconds = Math.max(0, log.usedSeconds + elapsedSegment);
      await tx.sessionSpeechLog.update({
        where: { id: log.id },
        data: {
          status: "COMPLETED",
          usedSeconds: finalUsedSeconds,
          endedAt: now,
        },
      });
      completed.push({
        id: log.id,
        councilorId: log.councilorId,
        usedSeconds: finalUsedSeconds,
      });
    }

    const updated = await tx.legislativeSession.update({
      where: { id: session.id },
      data: {
        tribuneSpeakerId: null,
        tribuneSpeechType: null,
        tribuneLeaderBonusApplied: false,
        tribuneDurationSeconds: null,
        tribuneRemainingSeconds: 0,
        tribuneRunning: false,
        tribuneStartedAt: null,
      },
    });

    return { updatedSession: updated, completedSummary: completed };
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_TRIBUNE_STOPPED",
    entityType: "LegislativeSession",
    entityId: session.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      previousSpeakerId: session.tribuneSpeakerId,
      completedSpeeches: completedSummary,
    },
  });

  publishPlenaryEvent({
    type: "TRIBUNE_UPDATED",
    chamberId,
    sessionId: session.id,
    payload: { action: "stop", completedSpeeches: completedSummary },
  });
  return updatedSession;
}

/**
 * Inscrição do próprio vereador na fila de oradores ("Pedir a Palavra") pelo App PWA.
 */
export async function requestSpeechFloor(params: {
  actor: ActorContext;
  councilorId: string;
  sessionId: string;
  speechType?: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const now = new Date();

  const [{ config }, councilor, session] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.councilorProfile.findFirst({
      where: { id: params.councilorId, chamberId, isActive: true },
    }),
    prisma.legislativeSession.findFirst({
      where: { id: params.sessionId, chamberId },
    }),
  ]);

  if (!councilor) {
    throw new PlenaryActionError(403, "Perfil de vereador não encontrado ou inativo nesta Câmara.");
  }
  if (!session) {
    throw new PlenaryActionError(404, "Sessão legislativa não encontrada nesta Câmara.");
  }
  if (session.status === "CLOSED") {
    throw new PlenaryActionError(409, "Sessão já encerrada; pedido de palavra indisponível.");
  }
  if (session.status === "SCHEDULED") {
    throw new PlenaryActionError(
      409,
      "Aguarde a abertura da sessão pela Mesa Diretora para pedir a palavra."
    );
  }
  if (session.tribuneSpeakerId === councilor.id) {
    throw new PlenaryActionError(409, "Você já está com a palavra na tribuna neste momento.");
  }

  const existingQueued = await prisma.sessionSpeechLog.findFirst({
    where: {
      chamberId,
      sessionId: session.id,
      councilorId: councilor.id,
      status: "QUEUED",
    },
  });
  if (existingQueued) {
    throw new PlenaryActionError(409, "Você já está inscrito na fila de oradores.");
  }

  const tribuneCfg = parseTribuneConfig(config.tribuneTimesJson);
  const defaultKey =
    session.currentPhase === "ORDEM_DO_DIA"
      ? "discussaoPlMin"
      : session.currentPhase === "CONSIDERACOES_FINAIS"
        ? "consideracoesFinaisMin"
        : "grandeExpedienteMin";
  const matchedOpt =
    resolveTribuneSpeechOption(tribuneCfg.options, params.speechType) ??
    resolveTribuneSpeechOption(tribuneCfg.options, defaultKey);
  const speechLabel =
    matchedOpt?.label ??
    (params.speechType?.trim() ? params.speechType.trim() : "Pronunciamento na Tribuna");

  const entry = await prisma.$transaction(async (tx) => {
    const lastQueued = await tx.sessionSpeechLog.findFirst({
      where: { chamberId, sessionId: session.id, status: "QUEUED" },
      orderBy: { queueOrder: "desc" },
      select: { queueOrder: true },
    });
    const nextOrder = (lastQueued?.queueOrder ?? 0) + 1;

    const created = await tx.sessionSpeechLog.create({
      data: {
        chamberId,
        sessionId: session.id,
        councilorId: councilor.id,
        speechType: speechLabel,
        status: "QUEUED",
        queueOrder: nextOrder,
        allocatedSeconds: 0,
        usedSeconds: 0,
        extraSeconds: 0,
      },
    });

    await tx.legislativeSession.updateMany({
      where: { id: session.id, chamberId },
      data: { updatedAt: now },
    });

    return created;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_SPEECH_REQUESTED",
    entityType: "SessionSpeechLog",
    entityId: entry.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      sessionId: session.id,
      councilorId: councilor.id,
      speechType: speechLabel,
      queueOrder: entry.queueOrder,
    },
  });

  publishPlenaryEvent({
    type: "SPEECH_QUEUE_UPDATED",
    chamberId,
    sessionId: session.id,
    payload: { action: "request", entryId: entry.id, councilorId: councilor.id },
  });

  return entry;
}

/**
 * Desistência do pedido de palavra pelo próprio vereador ("Sair da Fila").
 */
export async function cancelOwnSpeechRequest(params: {
  actor: ActorContext;
  councilorId: string;
  sessionId: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const now = new Date();

  const session = await prisma.legislativeSession.findFirst({
    where: { id: params.sessionId, chamberId },
  });
  if (!session) {
    throw new PlenaryActionError(404, "Sessão legislativa não encontrada nesta Câmara.");
  }

  const entry = await prisma.sessionSpeechLog.findFirst({
    where: {
      chamberId,
      sessionId: session.id,
      councilorId: params.councilorId,
      status: "QUEUED",
    },
    orderBy: { queueOrder: "asc" },
  });
  if (!entry) {
    throw new PlenaryActionError(404, "Você não possui pedido de palavra ativo na fila.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const cancelled = await tx.sessionSpeechLog.update({
      where: { id: entry.id },
      data: {
        status: "CANCELLED",
        endedAt: now,
      },
    });
    await tx.legislativeSession.updateMany({
      where: { id: session.id, chamberId },
      data: { updatedAt: now },
    });
    return cancelled;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_SPEECH_REQUEST_CANCELLED",
    entityType: "SessionSpeechLog",
    entityId: updated.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      sessionId: session.id,
      councilorId: params.councilorId,
    },
  });

  publishPlenaryEvent({
    type: "SPEECH_QUEUE_UPDATED",
    chamberId,
    sessionId: session.id,
    payload: { action: "cancel_own", entryId: updated.id, councilorId: params.councilorId },
  });

  return updated;
}

/**
 * Abre votação nominal em item da Ordem do Dia.
 * Exige `session.currentPhase === "ORDEM_DO_DIA"` e impede 2º turno na mesma sessão (Art. 144 §1º).
 */
export async function openAgendaVoting(params: {
  actor: ActorContext;
  agendaItemId: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const item = await prisma.sessionAgendaItem.findFirst({
    where: { id: params.agendaItemId, chamberId },
    include: {
      session: true,
      proposition: true,
    },
  });

  if (!item) {
    throw new PlenaryActionError(404, "Item da Ordem do Dia não encontrado nesta Câmara.");
  }

  const session = item.session;
  if (session.status === "SCHEDULED" || session.status === "CLOSED" || session.status === "SUSPENDED") {
    throw new PlenaryActionError(409, "A sessão deve estar aberta para iniciar votações.");
  }
  if (session.currentPhase !== "ORDEM_DO_DIA") {
    throw new PlenaryActionError(
      409,
      "Votações só podem ser abertas na fase ORDEM_DO_DIA (RI Art. 134)."
    );
  }
  if (item.votingStatus === "PROCLAIMED") {
    throw new PlenaryActionError(409, "Este item já teve seu resultado proclamado.");
  }
  if (item.votingStatus === "VOTING_OPEN") {
    throw new PlenaryActionError(409, "A votação deste item já está aberta.");
  }

  // Impede outra votação simultânea aberta na mesma sessão
  const anotherOpen = await prisma.sessionAgendaItem.findFirst({
    where: {
      chamberId,
      sessionId: session.id,
      id: { not: item.id },
      votingStatus: "VOTING_OPEN",
    },
  });
  if (anotherOpen) {
    throw new PlenaryActionError(
      409,
      "Já existe outra matéria com votação aberta nesta sessão. Encerre-a antes de abrir a próxima."
    );
  }

  // RI Art. 144 §1º: 2 turnos de discussão/votação devem ocorrer em sessões distintas
  if (item.proposition.requiredTurns === 2 && item.turnNumber === 2) {
    const sameSessionTurn1 = await prisma.sessionAgendaItem.findFirst({
      where: {
        chamberId,
        sessionId: session.id,
        propositionId: item.propositionId,
        turnNumber: 1,
        id: { not: item.id },
        votingStatus: { not: "WITHDRAWN" },
      },
    });
    if (sameSessionTurn1) {
      throw new PlenaryActionError(
        409,
        "RI Art. 144 §1º: matéria de 2 turnos não pode ter o 2º turno votado na mesma sessão do 1º turno."
      );
    }
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const nextItem = await tx.sessionAgendaItem.update({
      where: { id: item.id },
      data: {
        votingStatus: "VOTING_OPEN",
        result: null,
        votingOpenedAt: now,
        votingClosedAt: null,
      },
    });

    await tx.legislativeSession.updateMany({
      where: { id: session.id, chamberId },
      data: {
        activeAgendaItemId: item.id,
        tvMode: "VOTING",
        status: "IN_ORDER_OF_DAY",
        updatedAt: now,
      },
    });

    return nextItem;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_VOTING_OPENED",
    entityType: "SessionAgendaItem",
    entityId: item.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      sessionId: session.id,
      propositionId: item.propositionId,
      quorumType: item.quorumType,
      turnNumber: item.turnNumber,
    },
  });

  publishPlenaryEvent({
    type: "VOTING_OPENED",
    chamberId,
    sessionId: session.id,
    payload: { agendaItemId: item.id },
  });

  return updated;
}

/**
 * Recalcula contadores ao vivo de um item da pauta no banco de dados.
 */
async function syncAgendaItemLiveCounts(params: {
  chamberId: string;
  sessionId: string;
  agendaItemId: string;
}) {
  const [councilors, attendances, votes] = await Promise.all([
    prisma.councilorProfile.findMany({
      where: { chamberId: params.chamberId, isActive: true },
      select: { id: true },
    }),
    prisma.sessionAttendance.findMany({
      where: { chamberId: params.chamberId, sessionId: params.sessionId },
      select: { councilorId: true, status: true },
    }),
    prisma.plenaryVote.findMany({
      where: { chamberId: params.chamberId, agendaItemId: params.agendaItemId },
      select: { councilorId: true, vote: true },
    }),
  ]);

  const attMap = new Map(attendances.map((a) => [a.councilorId, a.status]));
  const voteMap = new Map(votes.map((v) => [v.councilorId, v.vote]));

  let presentCount = 0;
  let absentCount = 0;
  let impededCount = 0;
  let yesCount = 0;
  let noCount = 0;
  let abstainCount = 0;

  for (const c of councilors) {
    const att = attMap.get(c.id) ?? "ABSENT";
    const vote = voteMap.get(c.id) ?? null;

    if (att === "IMPEDED" || vote === "IMPEDED") {
      presentCount += 1;
      impededCount += 1;
      continue;
    }

    if (att === "PRESENT") {
      presentCount += 1;
    } else {
      absentCount += 1;
    }

    if (vote === "YES") yesCount += 1;
    else if (vote === "NO") noCount += 1;
    else if (vote === "ABSTAIN") abstainCount += 1;
  }

  return {
    presentCount,
    absentCount,
    impededCount,
    yesCount,
    noCount,
    abstainCount,
  };
}

/**
 * Voto de vereador via PWA (2 toques + retificação Art. 175 + voto Art. 33 do Presidente).
 */
export async function castCouncilorVote(params: {
  actor: ActorContext;
  councilorId: string;
  agendaItemId: string;
  vote: "YES" | "NO" | "ABSTAIN";
}) {
  const chamberId = assertChamberId(params.actor.chamberId);

  const [{ config }, councilor, agendaItem] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.councilorProfile.findFirst({
      where: { id: params.councilorId, chamberId, isActive: true },
    }),
    prisma.sessionAgendaItem.findFirst({
      where: { id: params.agendaItemId, chamberId },
      include: { session: true },
    }),
  ]);

  if (!councilor) {
    throw new PlenaryActionError(403, "Perfil de vereador não encontrado ou inativo nesta Câmara.");
  }
  if (!agendaItem) {
    throw new PlenaryActionError(404, "Item da pauta não encontrado nesta Câmara.");
  }

  const session = agendaItem.session;
  if (session.currentPhase !== "ORDEM_DO_DIA") {
    throw new PlenaryActionError(
      409,
      "Votos só podem ser registrados durante a fase ORDEM_DO_DIA."
    );
  }

  // Verifica presença e impedimento (Art. 161)
  const attendance = await prisma.sessionAttendance.findFirst({
    where: {
      chamberId,
      sessionId: session.id,
      councilorId: councilor.id,
    },
  });
  const existingVote = await prisma.plenaryVote.findFirst({
    where: {
      chamberId,
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
    },
  });

  if (attendance?.status === "IMPEDED" || existingVote?.vote === "IMPEDED") {
    throw new PlenaryActionError(
      403,
      "Vereador declarado impedido (RI Art. 161): sua presença conta para quórum, mas não pode votar."
    );
  }
  if (!attendance || attendance.status !== "PRESENT") {
    throw new PlenaryActionError(
      403,
      "Presença confirmada em plenário é obrigatória antes de registrar voto."
    );
  }

  // Caso especial: Presidente votando no desempate com votação em VOTING_CLOSED + TIED
  if (
    agendaItem.votingStatus === "VOTING_CLOSED" &&
    agendaItem.result === "TIED" &&
    !agendaItem.presidentVoted &&
    councilor.boardRole === "PRESIDENT"
  ) {
    if (params.vote === "ABSTAIN") {
      throw new PlenaryActionError(
        400,
        "No voto de desempate (Voto de Minerva — Art. 33), o Presidente deve escolher SIM ou NÃO."
      );
    }
    return castPresidentTiebreakVote({
      actor: params.actor,
      agendaItemId: agendaItem.id,
      vote: params.vote,
      castVia: "PWA",
    });
  }

  if (agendaItem.votingStatus !== "VOTING_OPEN") {
    throw new PlenaryActionError(
      409,
      "Votação encerrada ou não aberta — retificação proibida após encerramento (RI Art. 175)."
    );
  }

  // RI Art. 33: Presidente não vota em Maioria Simples durante votação normal
  if (
    councilor.boardRole === "PRESIDENT" &&
    !canPresidentVote({ quorumType: agendaItem.quorumType, isBoardElection: false, isTie: false })
  ) {
    throw new PlenaryActionError(
      403,
      "RI Art. 33: em matéria de Maioria Simples, o Presidente só vota em caso de empate (Voto de Minerva)."
    );
  }

  const now = new Date();
  const receiptHash = buildVoteReceiptHash({
    agendaItemId: agendaItem.id,
    councilorId: councilor.id,
    vote: params.vote,
    nowIso: now.toISOString(),
  });

  const isRectification = Boolean(existingVote);
  const rectifiedFrom = existingVote ? existingVote.vote : null;

  const savedVote = await prisma.plenaryVote.upsert({
    where: {
      agendaItemId_councilorId: {
        agendaItemId: agendaItem.id,
        councilorId: councilor.id,
      },
    },
    update: {
      vote: params.vote,
      rectifiedFrom,
      rectificationCount: { increment: 1 },
      castVia: "PWA",
      ipAddress: params.actor.ipAddress ?? null,
      receiptHash,
      votedAt: now,
    },
    create: {
      chamberId,
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
      vote: params.vote,
      isPresidentCastingVote: false,
      castVia: "PWA",
      ipAddress: params.actor.ipAddress ?? null,
      receiptHash,
      votedAt: now,
    },
  });

  const counts = await syncAgendaItemLiveCounts({
    chamberId,
    sessionId: session.id,
    agendaItemId: agendaItem.id,
  });

  await prisma.$transaction([
    prisma.sessionAgendaItem.update({
      where: { id: agendaItem.id },
      data: {
        yesCount: counts.yesCount,
        noCount: counts.noCount,
        abstainCount: counts.abstainCount,
        absentCount: counts.absentCount,
        impededCount: counts.impededCount,
        ...(councilor.boardRole === "PRESIDENT" ? { presidentVoted: true } : {}),
      },
    }),
    prisma.legislativeSession.updateMany({
      where: { id: session.id, chamberId },
      data: { updatedAt: now },
    }),
  ]);

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: isRectification ? "PLENARY_VOTE_RECTIFIED" : "PLENARY_VOTE_CAST",
    entityType: "PlenaryVote",
    entityId: savedVote.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
      vote: params.vote,
      rectifiedFrom,
      rectificationCount: savedVote.rectificationCount,
      councilorsCount: config.councilorsCount,
    },
  });

  publishPlenaryEvent({
    type: isRectification ? "VOTE_RECTIFIED" : "VOTE_CAST",
    chamberId,
    sessionId: session.id,
    payload: {
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
      vote: params.vote,
      counts,
    },
  });

  return { vote: savedVote, counts, rectifiedFrom };
}

/**
 * Voto de contingência / impedimento pela Mesa Diretora (`BOARD_CONTINGENCY`).
 */
export async function recordBoardContingencyVote(params: {
  actor: ActorContext;
  agendaItemId: string;
  councilorId: string;
  vote: PlenaryVoteChoice;
  justification: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const justification = params.justification.trim();
  if (justification.length < 5) {
    throw new PlenaryActionError(
      400,
      "Justificativa escrita obrigatória (mínimo 5 caracteres) para voto/impedimento em contingência."
    );
  }

  const [agendaItem, councilor] = await Promise.all([
    prisma.sessionAgendaItem.findFirst({
      where: { id: params.agendaItemId, chamberId },
      include: { session: true },
    }),
    prisma.councilorProfile.findFirst({
      where: { id: params.councilorId, chamberId, isActive: true },
    }),
  ]);

  if (!agendaItem) {
    throw new PlenaryActionError(404, "Item da pauta não encontrado nesta Câmara.");
  }
  if (!councilor) {
    throw new PlenaryActionError(404, "Vereador(a) não encontrado(a) nesta Câmara.");
  }
  if (agendaItem.session.currentPhase !== "ORDEM_DO_DIA") {
    throw new PlenaryActionError(
      409,
      "Contingência de voto requer a sessão na fase ORDEM_DO_DIA."
    );
  }
  if (agendaItem.votingStatus !== "VOTING_OPEN") {
    throw new PlenaryActionError(
      409,
      "A votação do item precisa estar aberta (`VOTING_OPEN`) para registrar contingência."
    );
  }

  // RI Art. 33 para voto de Presidente em Maioria Simples (permite IMPEDED mesmo para Presidente)
  if (
    params.vote !== "IMPEDED" &&
    councilor.boardRole === "PRESIDENT" &&
    !canPresidentVote({ quorumType: agendaItem.quorumType, isBoardElection: false, isTie: false })
  ) {
    throw new PlenaryActionError(
      403,
      "RI Art. 33: em matéria de Maioria Simples, o Presidente só vota no desempate."
    );
  }

  const now = new Date();
  const receiptHash = buildVoteReceiptHash({
    agendaItemId: agendaItem.id,
    councilorId: councilor.id,
    vote: params.vote,
    nowIso: now.toISOString(),
  });

  // Se contingência de voto YES/NO/ABSTAIN e vereador não tinha presença, garante presença em contingência
  const existingAtt = await prisma.sessionAttendance.findFirst({
    where: {
      chamberId,
      sessionId: agendaItem.sessionId,
      councilorId: councilor.id,
    },
  });
  if (!existingAtt || existingAtt.status === "ABSENT" || existingAtt.status === "JUSTIFIED_ABSENCE") {
    await prisma.sessionAttendance.upsert({
      where: {
        sessionId_councilorId: {
          sessionId: agendaItem.sessionId,
          councilorId: councilor.id,
        },
      },
      update: {
        status: params.vote === "IMPEDED" ? "IMPEDED" : "PRESENT",
        checkinMethod: "BOARD_CONTINGENCY",
        justification,
        checkedInAt: now,
        recordedByUserId: params.actor.userId,
      },
      create: {
        chamberId,
        sessionId: agendaItem.sessionId,
        councilorId: councilor.id,
        status: params.vote === "IMPEDED" ? "IMPEDED" : "PRESENT",
        checkinMethod: "BOARD_CONTINGENCY",
        justification,
        checkedInAt: now,
        recordedByUserId: params.actor.userId,
      },
    });
  }

  const existingVote = await prisma.plenaryVote.findFirst({
    where: {
      chamberId,
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
    },
  });

  const savedVote = await prisma.plenaryVote.upsert({
    where: {
      agendaItemId_councilorId: {
        agendaItemId: agendaItem.id,
        councilorId: councilor.id,
      },
    },
    update: {
      vote: params.vote,
      rectifiedFrom: existingVote ? existingVote.vote : null,
      rectificationCount: existingVote ? { increment: 1 } : 0,
      castVia: "BOARD_CONTINGENCY",
      ipAddress: params.actor.ipAddress ?? null,
      receiptHash,
      votedAt: now,
    },
    create: {
      chamberId,
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
      vote: params.vote,
      isPresidentCastingVote: false,
      castVia: "BOARD_CONTINGENCY",
      ipAddress: params.actor.ipAddress ?? null,
      receiptHash,
      votedAt: now,
    },
  });

  const counts = await syncAgendaItemLiveCounts({
    chamberId,
    sessionId: agendaItem.sessionId,
    agendaItemId: agendaItem.id,
  });

  await prisma.$transaction([
    prisma.sessionAgendaItem.update({
      where: { id: agendaItem.id },
      data: {
        yesCount: counts.yesCount,
        noCount: counts.noCount,
        abstainCount: counts.abstainCount,
        absentCount: counts.absentCount,
        impededCount: counts.impededCount,
        ...(councilor.boardRole === "PRESIDENT" && params.vote !== "IMPEDED"
          ? { presidentVoted: true }
          : {}),
      },
    }),
    prisma.legislativeSession.updateMany({
      where: { id: agendaItem.sessionId, chamberId },
      data: { updatedAt: now },
    }),
  ]);

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action:
      params.vote === "IMPEDED"
        ? "PLENARY_IMPEDIMENT_RECORDED"
        : "BOARD_CONTINGENCY_VOTE",
    entityType: "PlenaryVote",
    entityId: savedVote.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
      vote: params.vote,
      justification,
    },
  });

  publishPlenaryEvent({
    type: "VOTE_CAST",
    chamberId,
    sessionId: agendaItem.sessionId,
    payload: {
      agendaItemId: agendaItem.id,
      councilorId: councilor.id,
      vote: params.vote,
      counts,
    },
  });

  return { vote: savedVote, counts };
}

/**
 * Encerra votação aberta, totaliza votos e calcula resultado regimental.
 * Em caso de empate (Maioria Simples), mantém `VOTING_CLOSED` + `result = "TIED"` aguardando Voto de Minerva.
 */
export async function closeAgendaVoting(params: {
  actor: ActorContext;
  agendaItemId: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const [{ config }, agendaItem] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.sessionAgendaItem.findFirst({
      where: { id: params.agendaItemId, chamberId },
      include: { session: true },
    }),
  ]);

  if (!agendaItem) {
    throw new PlenaryActionError(404, "Item da pauta não encontrado nesta Câmara.");
  }
  if (agendaItem.votingStatus !== "VOTING_OPEN") {
    throw new PlenaryActionError(
      409,
      "Somente itens com votação aberta (`VOTING_OPEN`) podem ser encerrados."
    );
  }

  const counts = await syncAgendaItemLiveCounts({
    chamberId,
    sessionId: agendaItem.sessionId,
    agendaItemId: agendaItem.id,
  });

  const outcome = calculateVotingOutcome({
    councilorsCount: config.councilorsCount,
    quorumType: agendaItem.quorumType,
    presentCount: counts.presentCount,
    yesCount: counts.yesCount,
    noCount: counts.noCount,
  });

  const mappedResult: VotingResult =
    outcome.result === "NO_QUORUM" ? "POSTPONED" : outcome.result;
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.sessionAgendaItem.update({
      where: { id: agendaItem.id },
      data: {
        votingStatus: "VOTING_CLOSED",
        result: mappedResult,
        yesCount: counts.yesCount,
        noCount: counts.noCount,
        abstainCount: counts.abstainCount,
        absentCount: counts.absentCount,
        impededCount: counts.impededCount,
        votingClosedAt: now,
      },
    });

    await tx.legislativeSession.updateMany({
      where: { id: agendaItem.sessionId, chamberId },
      data: {
        tvMode: "RESULT",
        updatedAt: now,
      },
    });

    return item;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_VOTING_CLOSED",
    entityType: "SessionAgendaItem",
    entityId: agendaItem.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      counts,
      outcome,
      mappedResult,
    },
  });

  publishPlenaryEvent({
    type: "VOTING_CLOSED",
    chamberId,
    sessionId: agendaItem.sessionId,
    payload: {
      agendaItemId: agendaItem.id,
      result: mappedResult,
      counts,
    },
  });

  return { agendaItem: updated, counts, outcome };
}

/**
 * Voto de Minerva do Presidente (RI Art. 33) exclusivamente quando `VOTING_CLOSED` + `TIED` + `!presidentVoted`.
 */
export async function castPresidentTiebreakVote(params: {
  actor: ActorContext;
  agendaItemId: string;
  vote: "YES" | "NO";
  castVia?: "PWA" | "BOARD_CONTINGENCY";
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const [{ config }, agendaItem, president] = await Promise.all([
    getChamberConfigOrThrow(chamberId),
    prisma.sessionAgendaItem.findFirst({
      where: { id: params.agendaItemId, chamberId },
      include: { session: true },
    }),
    prisma.councilorProfile.findFirst({
      where: { chamberId, boardRole: "PRESIDENT", isActive: true },
    }),
  ]);

  if (!agendaItem) {
    throw new PlenaryActionError(404, "Item da pauta não encontrado nesta Câmara.");
  }
  if (!president) {
    throw new PlenaryActionError(404, "Presidente da Câmara não localizado para voto de desempate.");
  }
  if (
    agendaItem.votingStatus !== "VOTING_CLOSED" ||
    agendaItem.result !== "TIED" ||
    agendaItem.presidentVoted
  ) {
    throw new PlenaryActionError(
      409,
      "Voto de desempate permitido somente quando a votação estiver encerrada em EMPATE e o Presidente ainda não tiver votado."
    );
  }

  const now = new Date();
  const receiptHash = buildVoteReceiptHash({
    agendaItemId: agendaItem.id,
    councilorId: president.id,
    vote: params.vote,
    nowIso: now.toISOString(),
  });

  const savedVote = await prisma.plenaryVote.upsert({
    where: {
      agendaItemId_councilorId: {
        agendaItemId: agendaItem.id,
        councilorId: president.id,
      },
    },
    update: {
      vote: params.vote,
      isPresidentCastingVote: true,
      castVia: params.castVia ?? "BOARD_CONTINGENCY",
      ipAddress: params.actor.ipAddress ?? null,
      receiptHash,
      votedAt: now,
    },
    create: {
      chamberId,
      agendaItemId: agendaItem.id,
      councilorId: president.id,
      vote: params.vote,
      isPresidentCastingVote: true,
      castVia: params.castVia ?? "BOARD_CONTINGENCY",
      ipAddress: params.actor.ipAddress ?? null,
      receiptHash,
      votedAt: now,
    },
  });

  const counts = await syncAgendaItemLiveCounts({
    chamberId,
    sessionId: agendaItem.sessionId,
    agendaItemId: agendaItem.id,
  });

  const deliberationMin = getAbsoluteMajorityMin(config.councilorsCount);
  const effectivePresent = Math.max(counts.presentCount, deliberationMin);
  const outcome = calculateVotingOutcome({
    councilorsCount: config.councilorsCount,
    quorumType: agendaItem.quorumType,
    presentCount: effectivePresent,
    yesCount: counts.yesCount,
    noCount: counts.noCount,
  });

  const nextResult: VotingResult =
    outcome.result === "APPROVED" || outcome.result === "REJECTED"
      ? outcome.result
      : params.vote === "YES"
        ? "APPROVED"
        : "REJECTED";

  const updatedItem = await prisma.$transaction(async (tx) => {
    const item = await tx.sessionAgendaItem.update({
      where: { id: agendaItem.id },
      data: {
        presidentVoted: true,
        result: nextResult,
        yesCount: counts.yesCount,
        noCount: counts.noCount,
        abstainCount: counts.abstainCount,
        absentCount: counts.absentCount,
        impededCount: counts.impededCount,
      },
    });

    await tx.legislativeSession.updateMany({
      where: { id: agendaItem.sessionId, chamberId },
      data: {
        tvMode: "RESULT",
        updatedAt: now,
      },
    });

    return item;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_TIEBREAK_VOTE",
    entityType: "PlenaryVote",
    entityId: savedVote.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      agendaItemId: agendaItem.id,
      presidentCouncilorId: president.id,
      vote: params.vote,
      nextResult,
      counts,
    },
  });

  publishPlenaryEvent({
    type: "TIEBREAK_CAST",
    chamberId,
    sessionId: agendaItem.sessionId,
    payload: {
      agendaItemId: agendaItem.id,
      vote: params.vote,
      result: nextResult,
      counts,
    },
  });

  return { agendaItem: updatedItem, vote: savedVote, counts };
}

/**
 * Proclama o resultado oficial (`PROCLAIMED`) e atualiza a proposição correspondente.
 * BLOQUEIA (`409`) enquanto `result === "TIED"`.
 */
export async function proclaimAgendaResult(params: {
  actor: ActorContext;
  agendaItemId: string;
}) {
  const chamberId = assertChamberId(params.actor.chamberId);
  const agendaItem = await prisma.sessionAgendaItem.findFirst({
    where: { id: params.agendaItemId, chamberId },
    include: {
      session: true,
      proposition: true,
    },
  });

  if (!agendaItem) {
    throw new PlenaryActionError(404, "Item da pauta não encontrado nesta Câmara.");
  }
  if (agendaItem.votingStatus !== "VOTING_CLOSED") {
    throw new PlenaryActionError(
      409,
      "Encerre a votação antes de proclamar o resultado oficial."
    );
  }
  if (agendaItem.result === "TIED") {
    throw new PlenaryActionError(
      409,
      "Votação empatada: registre o Voto de Minerva do Presidente (RI Art. 33) antes de proclamar o resultado."
    );
  }
  if (agendaItem.result !== "APPROVED" && agendaItem.result !== "REJECTED") {
    throw new PlenaryActionError(
      409,
      "Item sem resultado deliberativo válido para proclamação (sem quórum ou adiado)."
    );
  }

  const now = new Date();
  const prop = agendaItem.proposition;
  let nextPropStatus: PropositionStatus = prop.status;
  let nextCompletedTurns = prop.completedTurns;
  let nextApprovedAt = prop.approvedAt;

  if (!agendaItem.amendmentId) {
    if (agendaItem.result === "APPROVED") {
      if (prop.type === "VETO") {
        nextPropStatus = "VETO_OVERTURNED";
      } else {
        nextCompletedTurns = Math.max(prop.completedTurns + 1, agendaItem.turnNumber);
        if (nextCompletedTurns >= prop.requiredTurns) {
          nextPropStatus = "APPROVED";
          nextApprovedAt = now;
        } else {
          nextPropStatus = "APPROVED_FIRST_TURN";
        }
      }
    } else if (agendaItem.result === "REJECTED") {
      nextPropStatus = prop.type === "VETO" ? "VETO_UPHELD" : "REJECTED";
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedItem = await tx.sessionAgendaItem.update({
      where: { id: agendaItem.id },
      data: {
        votingStatus: "PROCLAIMED",
        proclaimedAt: now,
      },
    });

    if (agendaItem.amendmentId) {
      await tx.amendment.update({
        where: { id: agendaItem.amendmentId },
        data: {
          status: agendaItem.result === "APPROVED" ? "APPROVED" : "REJECTED",
        },
      });
    } else {
      await tx.proposition.update({
        where: { id: prop.id },
        data: {
          completedTurns: nextCompletedTurns,
          status: nextPropStatus,
          approvedAt: nextApprovedAt,
        },
      });

      await tx.propositionMovement.create({
        data: {
          chamberId,
          propositionId: prop.id,
          fromStatus: prop.status,
          toStatus: nextPropStatus,
          stage: "Deliberação em Plenário",
          description: `Resultado proclamado (${agendaItem.turnNumber}º turno): ${agendaItem.result} (${agendaItem.yesCount} SIM, ${agendaItem.noCount} NÃO, ${agendaItem.abstainCount} ABSTENÇÃO).`,
          actorUserId: params.actor.userId,
        },
      });
    }

    await tx.legislativeSession.updateMany({
      where: { id: agendaItem.sessionId, chamberId },
      data: {
        tvMode: "RESULT",
        updatedAt: now,
      },
    });

    return updatedItem;
  });

  await createAuditLog({
    chamberId,
    userId: params.actor.userId,
    userRole: params.actor.userRole,
    action: "PLENARY_RESULT_PROCLAIMED",
    entityType: "SessionAgendaItem",
    entityId: agendaItem.id,
    ipAddress: params.actor.ipAddress,
    userAgent: params.actor.userAgent,
    payload: {
      propositionId: prop.id,
      amendmentId: agendaItem.amendmentId,
      result: agendaItem.result,
      nextPropStatus,
      nextCompletedTurns,
    },
  });

  publishPlenaryEvent({
    type: "RESULT_PROCLAIMED",
    chamberId,
    sessionId: agendaItem.sessionId,
    payload: {
      agendaItemId: agendaItem.id,
      result: agendaItem.result,
      propositionStatus: nextPropStatus,
    },
  });

  return { agendaItem: result, propositionStatus: nextPropStatus };
}

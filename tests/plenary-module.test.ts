import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
} from "@/lib/tenant-edge";

const mockState = {
  cookieToken: null as string | null,
  requestHeaders: new Headers(),
};

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && mockState.cookieToken
        ? { name, value: mockState.cookieToken }
        : undefined,
  }),
  headers: async () => mockState.requestHeaders,
}));

import { createUserSession, hashPassword } from "@/lib/auth";
import { computePlenaryQrBucket, generatePlenaryQrToken } from "@/lib/plenary-realtime";
import { submitCouncilorCheckin } from "@/lib/plenary/service";
import { GET as getTvRoute } from "@/app/api/plenario/tv/route";
import { GET as getStreamRoute } from "@/app/api/plenario/stream/route";
import { GET as getVereadorStateRoute } from "@/app/api/plenario/vereador/state/route";
import { POST as postVereadorCheckinRoute } from "@/app/api/plenario/vereador/checkin/route";
import { POST as postVereadorVoteRoute } from "@/app/api/plenario/vereador/vote/route";
import { GET as getMesaStateRoute } from "@/app/api/plenario/mesa/state/route";
import { POST as postMesaSessionRoute } from "@/app/api/plenario/mesa/session/route";
import { POST as postMesaContingencyAttendanceRoute } from "@/app/api/plenario/mesa/attendance/contingency/route";
import { POST as postMesaTribuneRoute } from "@/app/api/plenario/mesa/tribune/route";
import { POST as postMesaVotingOpenRoute } from "@/app/api/plenario/mesa/voting/open/route";
import { POST as postMesaVotingCloseRoute } from "@/app/api/plenario/mesa/voting/close/route";
import { POST as postMesaVotingProclaimRoute } from "@/app/api/plenario/mesa/voting/proclaim/route";
import { POST as postMesaContingencyVoteRoute } from "@/app/api/plenario/mesa/vote/contingency/route";
import { POST as postMesaTiebreakVoteRoute } from "@/app/api/plenario/mesa/vote/tiebreak/route";

const M2_CHAMBER_SLUG = "m2-plenario-test";
const M2_OTHER_SLUG = "m2-plenario-other";

function setTenantHeaders(slug: string, extra?: Record<string, string>) {
  const h = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
    "x-forwarded-for": "192.168.10.45",
  });
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      h.set(k, v);
    }
  }
  mockState.requestHeaders = h;
}

function makeJsonReq(url: string, body: unknown, ip = "192.168.10.45"): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
      "user-agent": "Vitest-M2",
    },
    body: JSON.stringify(body),
  });
}

describe("Milestone 2 — Plenário ao Vivo (PWA, Mesa Diretora, Painel TV & SSE)", () => {
  let chamberId = "";
  let otherChamberId = "";

  let secretaryToken = "";
  let presidentToken = "";
  let otherPresidentToken = "";

  const councilorTokens: string[] = [];
  const councilorIds: string[] = [];
  let presidentCouncilorId = "";
  let leaderCouncilorId = "";
  let nonLeaderCouncilorId = "";

  let sessionId = "";
  let propSimpleId = "";
  let propTwoTurnId = "";
  let propAbsId = "";

  let agendaSimpleId = "";
  let agendaTurn1Id = "";
  let agendaTurn2SameSessionId = "";
  let agendaAbsId = "";
  let otherSessionId = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [M2_CHAMBER_SLUG, M2_OTHER_SLUG] } },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: M2_CHAMBER_SLUG,
        name: "Câmara Teste M2 Plenário",
        officialName: "Poder Legislativo Teste M2",
        cnpj: "33.333.333/0001-33",
        municipality: "Teste M2",
        state: "PI",
        address: "Praça Central",
        phone: "(86) 3333-0001",
        email: "contato@m2-test.pi.gov.br",
        dpoName: "DPO M2",
        dpoEmail: "dpo@m2-test.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            councilorsCount: 9,
            quorumOpeningNumerator: 1,
            quorumOpeningDenominator: 3,
            plenaryLatitude: -5.8266,
            plenaryLongitude: -42.7397,
            plenaryRadiusMeters: 150,
            plenaryWifiCidrs: ["192.168.10.0/24", "127.0.0.1/32"],
            qrRotationSeconds: 60,
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: {
              retificacaoAtaMin: 3,
              grandeExpedienteMin: 5,
              discussaoPlMin: 10,
              orcamentoContasCassacaoMin: 15,
              leaderBonusFraction: 0.3333,
            },
          },
        },
      },
    });
    chamberId = chamber.id;

    const otherChamber = await prisma.chamber.create({
      data: {
        slug: M2_OTHER_SLUG,
        name: "Câmara Outra M2",
        officialName: "Poder Legislativo Outra M2",
        cnpj: "44.444.444/0001-44",
        municipality: "Outra M2",
        state: "PI",
        address: "Centro",
        phone: "(86) 3444-0001",
        email: "contato@m2-other.pi.gov.br",
        dpoName: "DPO Outra M2",
        dpoEmail: "dpo@m2-other.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: { grandeExpedienteMin: 5 },
          },
        },
      },
    });
    otherChamberId = otherChamber.id;

    const passwordHash = await hashPassword("PlenarioM2@2026");

    const secUser = await prisma.user.create({
      data: {
        chamberId,
        email: "secretaria@m2-test.pi.gov.br",
        name: "Secretária M2",
        passwordHash,
        role: "LEGISLATIVE_SECRETARY",
        isActive: true,
      },
    });
    secretaryToken = (
      await createUserSession({
        payload: {
          userId: secUser.id,
          chamberId,
          chamberSlug: M2_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "LEGISLATIVE_SECRETARY",
          name: secUser.name,
          email: secUser.email,
          councilorId: null,
        },
      })
    ).token;

    // 9 Vereadores: index 0 = PRESIDENT, index 1 = BOARD_MEMBER + Leader, index 2..8 = COUNCILOR
    for (let i = 0; i < 9; i++) {
      const isPres = i === 0;
      const isLeader = i === 1;
      const role = isPres ? "PRESIDENT" : isLeader ? "BOARD_MEMBER" : "COUNCILOR";
      const boardRole = isPres ? "PRESIDENT" : isLeader ? "FIRST_VICE_PRESIDENT" : "NONE";

      const u = await prisma.user.create({
        data: {
          chamberId,
          email: `ver${i + 1}@m2-test.pi.gov.br`,
          name: `Vereador M2 ${i + 1}`,
          passwordHash,
          role,
          isActive: true,
        },
      });
      const cp = await prisma.councilorProfile.create({
        data: {
          chamberId,
          userId: u.id,
          parliamentaryName: isPres ? "Ver. Presidente M2" : `Ver. M2 #${i + 1}`,
          party: isLeader ? "PT" : "MDB",
          boardRole,
          isPartyLeader: isLeader,
          mandateStart: new Date("2025-01-01T00:00:00Z"),
          mandateEnd: new Date("2028-12-31T23:59:59Z"),
          isActive: true,
        },
      });

      const sess = await createUserSession({
        payload: {
          userId: u.id,
          chamberId,
          chamberSlug: M2_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role,
          name: u.name,
          email: u.email,
          councilorId: cp.id,
        },
      });

      councilorIds.push(cp.id);
      councilorTokens.push(sess.token);
      if (isPres) {
        presidentCouncilorId = cp.id;
        presidentToken = sess.token;
      } else if (isLeader) {
        leaderCouncilorId = cp.id;
      } else if (!nonLeaderCouncilorId) {
        nonLeaderCouncilorId = cp.id;
      }
    }

    // Presidente da outra Câmara (isolamento)
    const otherPresUser = await prisma.user.create({
      data: {
        chamberId: otherChamberId,
        email: "pres@m2-other.pi.gov.br",
        name: "Presidente Outra M2",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });
    const otherPresProfile = await prisma.councilorProfile.create({
      data: {
        chamberId: otherChamberId,
        userId: otherPresUser.id,
        parliamentaryName: "Ver. Outro",
        party: "PSD",
        boardRole: "PRESIDENT",
        mandateStart: new Date("2025-01-01T00:00:00Z"),
        mandateEnd: new Date("2028-12-31T23:59:59Z"),
        isActive: true,
      },
    });
    otherPresidentToken = (
      await createUserSession({
        payload: {
          userId: otherPresUser.id,
          chamberId: otherChamberId,
          chamberSlug: M2_OTHER_SLUG,
          chamberCustomDomain: null,
          role: "PRESIDENT",
          name: otherPresUser.name,
          email: otherPresUser.email,
          councilorId: otherPresProfile.id,
        },
      })
    ).token;

    // Comitê e Proposições para pauta
    const cljrf = await prisma.committee.create({
      data: {
        chamberId,
        code: "CLJRF",
        name: "Comissão de Legislação",
        isMandatoryFirst: true,
      },
    });
    await prisma.committeeMember.create({
      data: {
        chamberId,
        committeeId: cljrf.id,
        councilorId: leaderCouncilorId,
        role: "RAPPORTEUR",
      },
    });

    const pSimple = await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "M2-2026-001",
        number: 1,
        year: 2026,
        type: "REQUERIMENTO",
        origin: "LEGISLATIVE",
        authorCouncilorId: leaderCouncilorId,
        authorName: "Ver. M2 #2",
        summary: "Requerimento simples para teste de empate e Art. 33",
        fullText: "Texto integral do requerimento M2-2026-001.",
        quorumType: "SIMPLE_MAJORITY",
        requiredTurns: 1,
        requiresCommitteeOpinion: false,
        status: "IN_AGENDA",
      },
    });
    propSimpleId = pSimple.id;

    const pTwoTurn = await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "M2-2026-002",
        number: 2,
        year: 2026,
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: leaderCouncilorId,
        authorName: "Ver. M2 #2",
        summary: "PL Ordinário em 2 turnos para validar Art. 144 §1º",
        fullText: "Texto integral do PL M2-2026-002.",
        quorumType: "SIMPLE_MAJORITY",
        requiredTurns: 2,
        status: "IN_AGENDA",
      },
    });
    propTwoTurnId = pTwoTurn.id;

    const pAbs = await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "M2-2026-003",
        number: 3,
        year: 2026,
        type: "PLC",
        origin: "EXECUTIVE",
        authorName: "Prefeitura Teste",
        summary: "PLC Maioria Absoluta — Presidente vota normalmente (Art. 33)",
        fullText: "Texto integral do PLC M2-2026-003.",
        quorumType: "ABSOLUTE_MAJORITY",
        requiredTurns: 1,
        requiresCommitteeOpinion: false,
        status: "IN_AGENDA",
      },
    });
    propAbsId = pAbs.id;

    await prisma.committeeReview.create({
      data: {
        chamberId,
        propositionId: propTwoTurnId,
        committeeId: cljrf.id,
        rapporteurId: leaderCouncilorId,
        deadlineAt: new Date(Date.now() + 5 * 86400_000),
        status: "IN_ANALYSIS",
      },
    });

    // Sessão principal da Câmara teste
    const session = await prisma.legislativeSession.create({
      data: {
        chamberId,
        number: 10,
        year: 2026,
        type: "ORDINARY",
        title: "10ª Sessão Ordinária Teste M2",
        scheduledAt: new Date(),
        status: "SCHEDULED",
        currentPhase: "PEQUENO_EXPEDIENTE",
        tvMode: "IDLE",
        attendanceOpen: false,
      },
    });
    sessionId = session.id;

    const aSimple = await prisma.sessionAgendaItem.create({
      data: {
        chamberId,
        sessionId,
        propositionId: propSimpleId,
        orderIndex: 1,
        turnNumber: 1,
        discussionType: "SINGLE_DISCUSSION",
        quorumType: "SIMPLE_MAJORITY",
      },
    });
    agendaSimpleId = aSimple.id;

    const aT1 = await prisma.sessionAgendaItem.create({
      data: {
        chamberId,
        sessionId,
        propositionId: propTwoTurnId,
        orderIndex: 2,
        turnNumber: 1,
        discussionType: "FIRST_DISCUSSION",
        quorumType: "SIMPLE_MAJORITY",
      },
    });
    agendaTurn1Id = aT1.id;

    const aT2 = await prisma.sessionAgendaItem.create({
      data: {
        chamberId,
        sessionId,
        propositionId: propTwoTurnId,
        orderIndex: 3,
        turnNumber: 2,
        discussionType: "SECOND_DISCUSSION",
        quorumType: "SIMPLE_MAJORITY",
      },
    });
    agendaTurn2SameSessionId = aT2.id;

    const aAbs = await prisma.sessionAgendaItem.create({
      data: {
        chamberId,
        sessionId,
        propositionId: propAbsId,
        orderIndex: 4,
        turnNumber: 1,
        discussionType: "SINGLE_DISCUSSION",
        quorumType: "ABSOLUTE_MAJORITY",
      },
    });
    agendaAbsId = aAbs.id;

    const otherSess = await prisma.legislativeSession.create({
      data: {
        chamberId: otherChamberId,
        number: 1,
        year: 2026,
        type: "ORDINARY",
        title: "Sessão Outra Câmara M2",
        scheduledAt: new Date(),
        status: "OPEN",
        attendanceOpen: true,
        qrSecret: "OTHER-SECRET",
      },
    });
    otherSessionId = otherSess.id;
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    setTenantHeaders(M2_CHAMBER_SLUG);
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { id: { in: [chamberId, otherChamberId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("exige quórum mínimo de 1/3 (3/9) para abrir a sessão e abre lista de presença com QR HMAC rotativo", async () => {
    mockState.cookieToken = secretaryToken;

    // Sem presentes -> 409 ao tentar abrir sessão
    const openFailRes = await postMesaSessionRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/session", {
        sessionId,
        action: "open",
      })
    );
    expect(openFailRes.status).toBe(409);

    // Abre lista de presença -> gera qrSecret + currentQrCode + currentQrExpiresAt
    const toggleRes = await postMesaSessionRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/session", {
        sessionId,
        action: "toggle_attendance",
        attendanceOpen: true,
      })
    );
    expect(toggleRes.status).toBe(200);
    const toggleJson = await toggleRes.json();
    expect(toggleJson.session.attendanceOpen).toBe(true);
    expect(toggleJson.session.qrSecret).toBeTruthy();
    expect(toggleJson.session.currentQrCode).toContain(`CAMARA:${sessionId}:`);

    // Endpoint público /api/plenario/tv retorna SVG inline sem vazar qrSecret
    const tvRes = await getTvRoute(new NextRequest("http://localhost/api/plenario/tv"));
    expect(tvRes.status).toBe(200);
    const tvData = await tvRes.json();
    expect(tvData.session.currentQrSvg).toContain("<svg");
    expect(tvData.session.currentQrShortCode).toHaveLength(12);
    expect(JSON.stringify(tvData)).not.toContain(toggleJson.session.qrSecret);
  });

  it("valida check-in antifraude em 3 camadas (GPS, Wi-Fi CIDR, QR atual + janela 15s + expirado)", async () => {
    const tvRes = await getTvRoute(new NextRequest("http://localhost/api/plenario/tv"));
    const tvData = await tvRes.json();
    const activeToken = tvData.session.currentQrToken as string;

    // 1. GPS fora do raio (lat/lon distante ~5km) -> 403 + AuditLog
    mockState.cookieToken = councilorTokens[1];
    const farGpsRes = await postVereadorCheckinRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/checkin", {
        sessionId,
        latitude: -5.88,
        longitude: -42.8,
        qrToken: activeToken,
      })
    );
    expect(farGpsRes.status).toBe(403);
    const farGpsJson = await farGpsRes.json();
    expect(farGpsJson.details.gpsValid).toBe(false);

    // 2. Wi-Fi CIDR inválido (IP externo) -> 403
    setTenantHeaders(M2_CHAMBER_SLUG, { "x-forwarded-for": "203.0.113.55" });
    const badWifiRes = await postVereadorCheckinRoute(
      makeJsonReq(
        "http://localhost/api/plenario/vereador/checkin",
        {
          sessionId,
          latitude: -5.8266,
          longitude: -42.7397,
          qrToken: activeToken,
        },
        "203.0.113.55"
      )
    );
    expect(badWifiRes.status).toBe(403);
    const badWifiJson = await badWifiRes.json();
    expect(badWifiJson.details.wifiValid).toBe(false);

    // 3. QR inválido/expirado -> 403
    setTenantHeaders(M2_CHAMBER_SLUG);
    const badQrRes = await postVereadorCheckinRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/checkin", {
        sessionId,
        latitude: -5.8266,
        longitude: -42.7397,
        qrToken: "INVALIDO1234",
      })
    );
    expect(badQrRes.status).toBe(403);

    // 4. Check-in válido para Vereadores #2, #3, #4 (3/9 -> atinge quórum de abertura 1/3)
    for (const idx of [1, 2, 3]) {
      mockState.cookieToken = councilorTokens[idx];
      const okRes = await postVereadorCheckinRoute(
        makeJsonReq("http://localhost/api/plenario/vereador/checkin", {
          sessionId,
          latitude: -5.8266,
          longitude: -42.7397,
          qrToken: activeToken,
        })
      );
      expect(okRes.status).toBe(200);
    }

    // 5. Tolerância de 15s após virada do bucket QR (`bucket - 1`) vs expiração após 15s
    const sessDb = await prisma.legislativeSession.findUniqueOrThrow({ where: { id: sessionId } });
    const rotation = 60;
    const bucket1000 = 1000;
    const tok1000 = generatePlenaryQrToken({
      sessionId,
      qrSecret: sessDb.qrSecret!,
      bucket: bucket1000,
      rotationSeconds: rotation,
    });
    const bucket1001StartMs = (bucket1000 + 1) * rotation * 1000;
    expect(computePlenaryQrBucket(bucket1001StartMs + 10_000, rotation)).toBe(1001);

    const graceOk = await submitCouncilorCheckin({
      actor: {
        chamberId,
        userId: (await prisma.user.findFirstOrThrow({ where: { chamberId, role: "LEGISLATIVE_SECRETARY" } })).id,
        userRole: "LEGISLATIVE_SECRETARY",
        ipAddress: "192.168.10.90",
      },
      councilorId: councilorIds[4],
      sessionId,
      latitude: -5.8266,
      longitude: -42.7397,
      qrToken: tok1000.shortCode,
      nowMs: bucket1001StartMs + 12_000,
    });
    expect(graceOk.usedGraceWindow).toBe(true);

    await expect(
      submitCouncilorCheckin({
        actor: {
          chamberId,
          userId: (await prisma.user.findFirstOrThrow({ where: { chamberId, role: "LEGISLATIVE_SECRETARY" } })).id,
          userRole: "LEGISLATIVE_SECRETARY",
          ipAddress: "192.168.10.91",
        },
        councilorId: councilorIds[5],
        sessionId,
        latitude: -5.8266,
        longitude: -42.7397,
        qrToken: tok1000.shortCode,
        nowMs: bucket1001StartMs + 16_000,
      })
    ).rejects.toMatchObject({ status: 403 });

    // Verifica AuditLog de rejeição e sucesso gravados
    const rejectedCount = await prisma.auditLog.count({
      where: { chamberId, action: "PLENARY_CHECKIN_REJECTED" },
    });
    expect(rejectedCount).toBeGreaterThanOrEqual(3);
  });

  it("abre sessão, exige justificativa na contingência da Mesa, aplica +1/3 da tribuna para líder e exige ORDEM_DO_DIA para votar", async () => {
    mockState.cookieToken = secretaryToken;

    // Agora com presentes >= 3/9 -> abre a sessão com sucesso!
    const openRes = await postMesaSessionRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/session", {
        sessionId,
        action: "open",
      })
    );
    expect(openRes.status).toBe(200);

    // Contingência sem justificativa válida -> 400
    const badContRes = await postMesaContingencyAttendanceRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/attendance/contingency", {
        sessionId,
        councilorId: councilorIds[5],
        status: "PRESENT",
        justification: "ok",
      })
    );
    expect(badContRes.status).toBe(400);

    // Vereador comum não pode usar contingência da Mesa -> 403
    mockState.cookieToken = councilorTokens[2];
    const forbiddenContRes = await postMesaContingencyAttendanceRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/attendance/contingency", {
        sessionId,
        councilorId: councilorIds[5],
        status: "PRESENT",
        justification: "Tentativa não autorizada",
      })
    );
    expect(forbiddenContRes.status).toBe(403);

    // Secretária registra Ver #6 PRESENT e Ver #7 IMPEDED (Art. 161) em contingência
    mockState.cookieToken = secretaryToken;
    const okContPresent = await postMesaContingencyAttendanceRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/attendance/contingency", {
        sessionId,
        councilorId: councilorIds[5],
        status: "PRESENT",
        justification: "Bateria do celular esgotada em plenário",
      })
    );
    expect(okContPresent.status).toBe(200);

    const okContImpeded = await postMesaContingencyAttendanceRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/attendance/contingency", {
        sessionId,
        councilorId: councilorIds[6],
        status: "IMPEDED",
        justification: "Impedimento declarado nos termos do RI Art. 161",
      })
    );
    expect(okContImpeded.status).toBe(200);

    // Tribuna: não-líder (5 min = 300s) vs líder partidário (5 min + 1/3 = 400s)
    const tribNonLeader = await postMesaTribuneRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/tribune", {
        sessionId,
        action: "start",
        speakerId: nonLeaderCouncilorId,
        speechType: "grandeExpedienteMin",
      })
    );
    expect(tribNonLeader.status).toBe(200);
    const tribNonLeaderJson = await tribNonLeader.json();
    expect(tribNonLeaderJson.session.tribuneDurationSeconds).toBe(300);
    expect(tribNonLeaderJson.session.tribuneLeaderBonusApplied).toBe(false);

    const tribLeader = await postMesaTribuneRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/tribune", {
        sessionId,
        action: "start",
        speakerId: leaderCouncilorId,
        speechType: "grandeExpedienteMin",
      })
    );
    expect(tribLeader.status).toBe(200);
    const tribLeaderJson = await tribLeader.json();
    expect(tribLeaderJson.session.tribuneDurationSeconds).toBe(400);
    expect(tribLeaderJson.session.tribuneLeaderBonusApplied).toBe(true);

    // Pausar e encerrar tribuna
    expect(
      (
        await postMesaTribuneRoute(
          makeJsonReq("http://localhost/api/plenario/mesa/tribune", {
            sessionId,
            action: "pause",
          })
        )
      ).status
    ).toBe(200);
    expect(
      (
        await postMesaTribuneRoute(
          makeJsonReq("http://localhost/api/plenario/mesa/tribune", {
            sessionId,
            action: "stop",
          })
        )
      ).status
    ).toBe(200);

    // Tentar abrir votação ainda em PEQUENO_EXPEDIENTE -> 409
    const earlyVoteOpen = await postMesaVotingOpenRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/open", {
        agendaItemId: agendaSimpleId,
      })
    );
    expect(earlyVoteOpen.status).toBe(409);

    // Avançar fase para ORDEM_DO_DIA
    const phaseRes = await postMesaSessionRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/session", {
        sessionId,
        action: "set_phase",
        phase: "ORDEM_DO_DIA",
      })
    );
    expect(phaseRes.status).toBe(200);

    // Bloqueia 2º turno na mesma sessão para matéria de 2 turnos (RI Art. 144 §1º)
    const secondTurnSameSession = await postMesaVotingOpenRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/open", {
        agendaItemId: agendaTurn2SameSessionId,
      })
    );
    expect(secondTurnSameSession.status).toBe(409);
  });

  it("aplica Art. 161 (impedido), retificação Art. 175, Art. 33 do Presidente, empate -> VOTING_CLOSED -> Voto de Minerva -> PROCLAIMED", async () => {
    // Presidente também registra presença na Mesa para acompanhar sessão
    mockState.cookieToken = secretaryToken;
    await postMesaContingencyAttendanceRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/attendance/contingency", {
        sessionId,
        councilorId: presidentCouncilorId,
        status: "PRESENT",
        justification: "Presidindo a sessão em plenário",
      })
    );

    // Abre votação da matéria de Maioria Simples (agendaSimpleId)
    const openRes = await postMesaVotingOpenRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/open", {
        agendaItemId: agendaSimpleId,
      })
    );
    expect(openRes.status).toBe(200);

    // Art. 33: Presidente NÃO pode votar em Maioria Simples durante VOTING_OPEN -> 403
    mockState.cookieToken = presidentToken;
    const presEarlyVote = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaSimpleId,
        vote: "YES",
      })
    );
    expect(presEarlyVote.status).toBe(403);

    // Art. 161: Vereador #7 (IMPEDED) não pode votar, mas sua presença conta para quórum -> 403
    mockState.cookieToken = councilorTokens[6];
    const impededVote = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaSimpleId,
        vote: "YES",
      })
    );
    expect(impededVote.status).toBe(403);

    // Vereador #2 vota NO e depois retifica para YES enquanto VOTING_OPEN (Art. 175)
    mockState.cookieToken = councilorTokens[1];
    const firstVote = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaSimpleId,
        vote: "NO",
      })
    );
    expect(firstVote.status).toBe(200);

    const rectifiedVote = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaSimpleId,
        vote: "YES",
      })
    );
    expect(rectifiedVote.status).toBe(200);
    const rectJson = await rectifiedVote.json();
    expect(rectJson.rectifiedFrom).toBe("NO");
    expect(rectJson.vote.rectificationCount).toBe(1);

    // Monta empate 2 x 2: Ver #3 = YES, Ver #4 = NO, Ver #5 = NO, Ver #6 = ABSTAIN
    mockState.cookieToken = councilorTokens[2];
    expect(
      (
        await postVereadorVoteRoute(
          makeJsonReq("http://localhost/api/plenario/vereador/vote", {
            agendaItemId: agendaSimpleId,
            vote: "YES",
          })
        )
      ).status
    ).toBe(200);

    mockState.cookieToken = councilorTokens[3];
    expect(
      (
        await postVereadorVoteRoute(
          makeJsonReq("http://localhost/api/plenario/vereador/vote", {
            agendaItemId: agendaSimpleId,
            vote: "NO",
          })
        )
      ).status
    ).toBe(200);

    mockState.cookieToken = councilorTokens[4];
    expect(
      (
        await postVereadorVoteRoute(
          makeJsonReq("http://localhost/api/plenario/vereador/vote", {
            agendaItemId: agendaSimpleId,
            vote: "NO",
          })
        )
      ).status
    ).toBe(200);

    mockState.cookieToken = councilorTokens[5];
    expect(
      (
        await postVereadorVoteRoute(
          makeJsonReq("http://localhost/api/plenario/vereador/vote", {
            agendaItemId: agendaSimpleId,
            vote: "ABSTAIN",
          })
        )
      ).status
    ).toBe(200);

    // Encerra votação -> VOTING_CLOSED + TIED (2 SIM x 2 NÃO, quórum 7/9 >= 5)
    mockState.cookieToken = secretaryToken;
    const closeRes = await postMesaVotingCloseRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/close", {
        agendaItemId: agendaSimpleId,
      })
    );
    expect(closeRes.status).toBe(200);
    const closeJson = await closeRes.json();
    expect(closeJson.agendaItem.votingStatus).toBe("VOTING_CLOSED");
    expect(closeJson.agendaItem.result).toBe("TIED");
    expect(closeJson.counts.impededCount).toBe(1);
    expect(closeJson.counts.presentCount).toBe(7);

    // Art. 175: retificação após VOTING_CLOSED é proibida -> 409
    mockState.cookieToken = councilorTokens[1];
    const lateRectify = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaSimpleId,
        vote: "NO",
      })
    );
    expect(lateRectify.status).toBe(409);

    // Proclamar resultado enquanto EMPATADO é bloqueado -> 409
    mockState.cookieToken = secretaryToken;
    const blockedProclaim = await postMesaVotingProclaimRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/proclaim", {
        agendaItemId: agendaSimpleId,
      })
    );
    expect(blockedProclaim.status).toBe(409);

    // Presidente registra Voto de Minerva via /api/plenario/vereador/vote (ou /mesa/vote/tiebreak)
    mockState.cookieToken = presidentToken;
    const tiebreakRes = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaSimpleId,
        vote: "YES",
      })
    );
    expect(tiebreakRes.status).toBe(200);
    const tbJson = await tiebreakRes.json();
    expect(tbJson.vote.isPresidentCastingVote).toBe(true);
    expect(tbJson.agendaItem.presidentVoted).toBe(true);
    expect(tbJson.agendaItem.result).toBe("APPROVED");

    // Segundo voto de desempate bloqueado -> 409
    mockState.cookieToken = secretaryToken;
    const dupTiebreak = await postMesaTiebreakVoteRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/vote/tiebreak", {
        agendaItemId: agendaSimpleId,
        vote: "NO",
      })
    );
    expect(dupTiebreak.status).toBe(409);

    // Agora proclamar resultado funciona e atualiza a Proposição para APPROVED
    const proclaimRes = await postMesaVotingProclaimRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/proclaim", {
        agendaItemId: agendaSimpleId,
      })
    );
    expect(proclaimRes.status).toBe(200);
    const procJson = await proclaimRes.json();
    expect(procJson.agendaItem.votingStatus).toBe("PROCLAIMED");
    expect(procJson.propositionStatus).toBe("APPROVED");

    // Agora testa matéria de Maioria Absoluta (agendaAbsId): Presidente PODE votar durante VOTING_OPEN (Art. 33)
    expect(
      (
        await postMesaVotingOpenRoute(
          makeJsonReq("http://localhost/api/plenario/mesa/voting/open", {
            agendaItemId: agendaAbsId,
          })
        )
      ).status
    ).toBe(200);

    mockState.cookieToken = presidentToken;
    const presAbsVote = await postVereadorVoteRoute(
      makeJsonReq("http://localhost/api/plenario/vereador/vote", {
        agendaItemId: agendaAbsId,
        vote: "YES",
      })
    );
    expect(presAbsVote.status).toBe(200);

    // Voto em contingência pela Mesa em item aberto (Ver #6)
    mockState.cookieToken = secretaryToken;
    const contVote = await postMesaContingencyVoteRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/vote/contingency", {
        agendaItemId: agendaAbsId,
        councilorId: councilorIds[5],
        vote: "YES",
        justification: "Falha temporária no Wi-Fi do tablet do vereador",
      })
    );
    expect(contVote.status).toBe(200);

    // Fecha votação de Maioria Absoluta (2 SIM < 5/9 -> REJECTED)
    const closeAbs = await postMesaVotingCloseRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/close", {
        agendaItemId: agendaAbsId,
      })
    );
    expect(closeAbs.status).toBe(200);
    expect((await closeAbs.json()).agendaItem.result).toBe("REJECTED");

    // Valida 1º turno de matéria de 2 turnos -> APPROVED_FIRST_TURN
    await postMesaVotingOpenRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/open", {
        agendaItemId: agendaTurn1Id,
      })
    );
    for (const idx of [1, 2, 3, 4]) {
      mockState.cookieToken = councilorTokens[idx];
      await postVereadorVoteRoute(
        makeJsonReq("http://localhost/api/plenario/vereador/vote", {
          agendaItemId: agendaTurn1Id,
          vote: "YES",
        })
      );
    }
    mockState.cookieToken = secretaryToken;
    await postMesaVotingCloseRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/close", {
        agendaItemId: agendaTurn1Id,
      })
    );
    const procTurn1 = await postMesaVotingProclaimRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/voting/proclaim", {
        agendaItemId: agendaTurn1Id,
      })
    );
    expect(procTurn1.status).toBe(200);
    expect((await procTurn1.json()).propositionStatus).toBe("APPROVED_FIRST_TURN");
  });

  it("entrega SSE (/api/plenario/stream) com headers corretos, estado vereador/mesa e garante isolamento estrito por chamberId", async () => {
    // 1. SSE /api/plenario/stream
    const ac = new AbortController();
    const streamRes = await getStreamRoute(
      new NextRequest("http://localhost/api/plenario/stream", {
        signal: ac.signal,
      })
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("content-type")).toContain("text/event-stream");
    expect(streamRes.headers.get("x-accel-buffering")).toBe("no");

    const reader = streamRes.body!.getReader();
    const firstChunk = await reader.read();
    const decoded = new TextDecoder().decode(firstChunk.value);
    expect(decoded).toContain("event: snapshot");
    expect(decoded).toContain(M2_CHAMBER_SLUG);
    ac.abort();

    // 2. GET /api/plenario/vereador/state inclui Minhas Comissões e Ordem do Dia
    mockState.cookieToken = councilorTokens[1]; // leaderCouncilorId
    const verStateRes = await getVereadorStateRoute(
      new NextRequest("http://localhost/api/plenario/vereador/state")
    );
    expect(verStateRes.status).toBe(200);
    const verState = await verStateRes.json();
    expect(verState.myCommittees).toHaveLength(1);
    expect(verState.myCommittees[0].reviews).toHaveLength(1);
    expect(verState.myCommittees[0].reviews[0].isRapporteur).toBe(true);

    // 3. GET /api/plenario/mesa/state
    mockState.cookieToken = secretaryToken;
    const mesaStateRes = await getMesaStateRoute(
      new NextRequest("http://localhost/api/plenario/mesa/state")
    );
    expect(mesaStateRes.status).toBe(200);
    const mesaState = await mesaStateRes.json();
    expect(mesaState.agendaItems.length).toBeGreaterThanOrEqual(4);

    // 4. Isolamento cross-tenant: Presidente da outra Câmara NÃO acessa Câmara M2 (403)
    mockState.cookieToken = otherPresidentToken;
    const crossRes = await getMesaStateRoute(
      new NextRequest("http://localhost/api/plenario/mesa/state")
    );
    expect(crossRes.status).toBe(403);

    // 5. Secretária da Câmara M2 NÃO opera sessão da outra Câmara (404)
    mockState.cookieToken = secretaryToken;
    const crossSessionRes = await postMesaSessionRoute(
      makeJsonReq("http://localhost/api/plenario/mesa/session", {
        sessionId: otherSessionId,
        action: "close",
      })
    );
    expect(crossSessionRes.status).toBe(404);

    // 6. Host desconhecido em endpoint público /api/plenario/tv -> fail-closed 404
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "camara-inexistente.gov.br",
      [CHAMBER_SOURCE_HEADER]: "custom_domain",
    });
    const unknownTv = await getTvRoute(new NextRequest("http://localhost/api/plenario/tv"));
    expect(unknownTv.status).toBe(404);
  });
});

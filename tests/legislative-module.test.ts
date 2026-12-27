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
import { subscribePlenaryEvents } from "@/lib/plenary-realtime";
import {
  GET as getPropositions,
  POST as postProposition,
} from "@/app/api/legislativo/propositions/route";
import { PATCH as patchProposition } from "@/app/api/legislativo/propositions/[id]/route";
import { POST as dispatchProposition } from "@/app/api/legislativo/propositions/[id]/dispatch/route";
import { POST as postAutograph } from "@/app/api/legislativo/propositions/[id]/autograph/route";
import { POST as postSanctionVeto } from "@/app/api/legislativo/propositions/[id]/sanction-veto/route";
import { GET as exportPropositionDoc } from "@/app/api/legislativo/propositions/[id]/export/route";
import { POST as postCommitteeMember } from "@/app/api/legislativo/committees/members/route";
import { POST as postCommitteeAttendance } from "@/app/api/legislativo/committees/attendance/route";
import { POST as postCommitteeVote } from "@/app/api/legislativo/committees/reviews/[reviewId]/vote/route";
import { POST as postViewRequest } from "@/app/api/legislativo/committees/reviews/[reviewId]/view-request/route";
import { POST as postAvocate } from "@/app/api/legislativo/committees/reviews/[reviewId]/avocate/route";
import { POST as postAmendment } from "@/app/api/legislativo/amendments/route";
import { PATCH as patchAmendment } from "@/app/api/legislativo/amendments/[id]/route";
import { POST as postSession } from "@/app/api/legislativo/sessions/route";
import { POST as postDeliverAgenda } from "@/app/api/legislativo/sessions/[id]/deliver-agenda/route";
import { POST as postAgendaItem } from "@/app/api/legislativo/sessions/[id]/agenda/route";
import { POST as postGenerateMinutes } from "@/app/api/legislativo/minutes/generate/route";
import { POST as postFinalizeMinutes } from "@/app/api/legislativo/minutes/[id]/finalize/route";
import { GET as exportMinutesDoc } from "@/app/api/legislativo/minutes/[id]/export/route";

const M1_SLUG = "m1-legislative-test";
const M1_OTHER_SLUG = "m1-other-chamber";

function makeJsonReq(url: string, method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": "127.0.0.1" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("Milestone 1 — Sistema Legislativo Integrado (Regras Regimentais + Dimensão 20)", () => {
  let chamberId = "";
  let otherChamberId = "";

  let secretaryToken = "";
  let presidentToken = "";
  let c1Token = "";
  let c2Token = "";
  let c3Token = "";
  let otherPresidentToken = "";

  let presidentProfileId = "";
  let c1ProfileId = "";
  let c2ProfileId = "";
  let c3ProfileId = "";
  let c4ProfileId = "";

  let cljrfId = "";
  let cfoId = "";
  let cospaId = "";
  let cesasId = "";

  let futureSession72hId = "";
  let futureSession10hId = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [M1_SLUG, M1_OTHER_SLUG] } },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: M1_SLUG,
        name: "Câmara Teste Legislativo M1",
        officialName: "Poder Legislativo Teste M1",
        cnpj: "33.333.333/0001-33",
        municipality: "Teste M1",
        state: "PI",
        address: "Centro",
        phone: "(86) 3333-3333",
        email: "contato@m1.pi.gov.br",
        dpoName: "DPO M1",
        dpoEmail: "dpo@m1.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            councilorsCount: 9,
            maxCommitteesPerCouncilor: 2,
            presidentCanJoinCommittee: false,
            committeeAbsenceDismissalConsecutive: 3,
            committeeAbsenceDismissalIntercalated: 5,
            protocolAdvanceHours: 48,
            agendaDeliveryAdvanceHours: 24,
            committeeDeadlineOrdinaryDays: 10,
            committeeDeadlineUrgencyDays: 5,
            committeeDeadlineSpecialDays: 20,
            committeeViewRequestDays: 3,
            committeeAvocationHours: 48,
            lomAmendmentIntersticeDays: 10,
            autographDeadlineBusinessDays: 10,
            sanctionVetoDeadlineBusinessDays: 15,
            vetoJudgmentDeadlineDays: 30,
            mayorAccountsDeadlineDays: 90,
            officialGazetteDeadlineDays: 10,
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: { discussaoPlMin: 10 },
          },
        },
      },
    });
    chamberId = chamber.id;

    const otherChamber = await prisma.chamber.create({
      data: {
        slug: M1_OTHER_SLUG,
        name: "Câmara Outra M1",
        officialName: "Poder Legislativo Outra M1",
        cnpj: "44.444.444/0001-44",
        municipality: "Outra M1",
        state: "PI",
        address: "Centro",
        phone: "(86) 3444-4444",
        email: "contato@m1-other.pi.gov.br",
        dpoName: "DPO Outra",
        dpoEmail: "dpo@m1-other.pi.gov.br",
        isActive: true,
      },
    });
    otherChamberId = otherChamber.id;

    const pwHash = await hashPassword("TesteM1@2026");

    // Secretaria
    const secUser = await prisma.user.create({
      data: {
        chamberId,
        email: "sec@m1.pi.gov.br",
        name: "Secretária M1",
        passwordHash: pwHash,
        role: "LEGISLATIVE_SECRETARY",
      },
    });
    secretaryToken = (
      await createUserSession({
        payload: {
          userId: secUser.id,
          chamberId,
          chamberSlug: M1_SLUG,
          chamberCustomDomain: null,
          role: "LEGISLATIVE_SECRETARY",
          name: secUser.name,
          email: secUser.email,
          councilorId: null,
        },
      })
    ).token;

    // Presidente
    const presUser = await prisma.user.create({
      data: {
        chamberId,
        email: "pres@m1.pi.gov.br",
        name: "Presidente M1",
        passwordHash: pwHash,
        role: "PRESIDENT",
      },
    });
    const presProf = await prisma.councilorProfile.create({
      data: {
        chamberId,
        userId: presUser.id,
        parliamentaryName: "Ver. Presidente M1",
        party: "MDB",
        boardRole: "PRESIDENT",
        mandateStart: new Date("2025-01-01T00:00:00Z"),
        mandateEnd: new Date("2028-12-31T23:59:59Z"),
      },
    });
    presidentProfileId = presProf.id;
    presidentToken = (
      await createUserSession({
        payload: {
          userId: presUser.id,
          chamberId,
          chamberSlug: M1_SLUG,
          chamberCustomDomain: null,
          role: "PRESIDENT",
          name: presUser.name,
          email: presUser.email,
          councilorId: presProf.id,
        },
      })
    ).token;

    // 4 Vereadores comuns (c1, c2, c3 na CLJRF; c4 fora para testar limite de 2 comissões)
    async function createCouncilor(idx: number, role: "BOARD_MEMBER" | "COUNCILOR") {
      const u = await prisma.user.create({
        data: {
          chamberId,
          email: `ver${idx}@m1.pi.gov.br`,
          name: `Vereador ${idx} M1`,
          passwordHash: pwHash,
          role,
        },
      });
      const p = await prisma.councilorProfile.create({
        data: {
          chamberId,
          userId: u.id,
          parliamentaryName: `Ver. Teste ${idx}`,
          party: "PT",
          boardRole: role === "BOARD_MEMBER" ? "FIRST_SECRETARY" : "NONE",
          mandateStart: new Date("2025-01-01T00:00:00Z"),
          mandateEnd: new Date("2028-12-31T23:59:59Z"),
        },
      });
      const tok = (
        await createUserSession({
          payload: {
            userId: u.id,
            chamberId,
            chamberSlug: M1_SLUG,
            chamberCustomDomain: null,
            role,
            name: u.name,
            email: u.email,
            councilorId: p.id,
          },
        })
      ).token;
      return { profileId: p.id, token: tok };
    }

    const c1 = await createCouncilor(1, "BOARD_MEMBER");
    const c2 = await createCouncilor(2, "COUNCILOR");
    const c3 = await createCouncilor(3, "COUNCILOR");
    const c4 = await createCouncilor(4, "COUNCILOR");
    c1ProfileId = c1.profileId;
    c1Token = c1.token;
    c2ProfileId = c2.profileId;
    c2Token = c2.token;
    c3ProfileId = c3.profileId;
    c3Token = c3.token;
    c4ProfileId = c4.profileId;

    // 4 Comissões Permanentes
    const cljrf = await prisma.committee.create({
      data: {
        chamberId,
        code: "CLJRF",
        name: "Comissão de Legislação, Justiça e Redação Final",
        type: "PERMANENT",
        orderIndex: 1,
        isMandatoryFirst: true,
      },
    });
    const cfo = await prisma.committee.create({
      data: {
        chamberId,
        code: "CFO",
        name: "Comissão de Finanças e Orçamento",
        type: "PERMANENT",
        orderIndex: 2,
      },
    });
    const cospa = await prisma.committee.create({
      data: {
        chamberId,
        code: "COSPA",
        name: "Comissão de Obras",
        type: "PERMANENT",
        orderIndex: 3,
      },
    });
    const cesas = await prisma.committee.create({
      data: {
        chamberId,
        code: "CESAS",
        name: "Comissão de Educação e Saúde",
        type: "PERMANENT",
        orderIndex: 4,
      },
    });
    cljrfId = cljrf.id;
    cfoId = cfo.id;
    cospaId = cospa.id;
    cesasId = cesas.id;

    // Membros da CLJRF: c1, c2, c3
    await prisma.committeeMember.createMany({
      data: [
        { chamberId, committeeId: cljrfId, councilorId: c1ProfileId, role: "PRESIDENT" },
        { chamberId, committeeId: cljrfId, councilorId: c2ProfileId, role: "RAPPORTEUR" },
        { chamberId, committeeId: cljrfId, councilorId: c3ProfileId, role: "MEMBER" },
        // CFO: c1, c2, c4 (c1 e c2 ficam em 2 comissões)
        { chamberId, committeeId: cfoId, councilorId: c1ProfileId, role: "PRESIDENT" },
        { chamberId, committeeId: cfoId, councilorId: c2ProfileId, role: "RAPPORTEUR" },
        { chamberId, committeeId: cfoId, councilorId: c4ProfileId, role: "MEMBER" },
      ],
    });

    // Critérios PNTP Dimensão 20 da Câmara M1
    const oldDate = new Date("2026-01-01T12:00:00Z");
    const oldDue = new Date("2026-01-31T12:00:00Z");
    for (const code of ["20.2", "20.3", "20.4", "20.5", "20.6", "20.7", "20.8", "20.9", "20.11"]) {
      await prisma.pntpCriterion.create({
        data: {
          chamberId,
          code,
          dimension: 20,
          dimensionName: "Atividades Finalísticas",
          title: `Critério ${code}`,
          level: "MANDATORY",
          routeSlug: "/transparencia/atas",
          slaDays: 30,
          ownerRole: "LEGISLATIVE_SECRETARY",
          ownerSector: "Secretaria Legislativa",
          lastRealUpdatedAt: oldDate,
          nextDueAt: oldDue,
          alertStatus: "RED",
          isCompliant: false,
        },
      });
    }

    // Sessões agendadas: uma a 10h (para testar lateForNextSession=true) e outra a 72h
    const now = Date.now();
    const s10 = await prisma.legislativeSession.create({
      data: {
        chamberId,
        number: 1,
        year: 2026,
        type: "ORDINARY",
        title: "1ª Sessão Ordinária M1 (10h)",
        scheduledAt: new Date(now + 10 * 60 * 60 * 1000),
        status: "SCHEDULED",
      },
    });
    const s72 = await prisma.legislativeSession.create({
      data: {
        chamberId,
        number: 2,
        year: 2026,
        type: "ORDINARY",
        title: "2ª Sessão Ordinária M1 (72h)",
        scheduledAt: new Date(now + 72 * 60 * 60 * 1000),
        status: "SCHEDULED",
      },
    });
    futureSession10hId = s10.id;
    futureSession72hId = s72.id;

    // Outra Câmara (isolamento)
    const otherPres = await prisma.user.create({
      data: {
        chamberId: otherChamberId,
        email: "pres@m1-other.pi.gov.br",
        name: "Presidente Outra M1",
        passwordHash: pwHash,
        role: "PRESIDENT",
      },
    });
    otherPresidentToken = (
      await createUserSession({
        payload: {
          userId: otherPres.id,
          chamberId: otherChamberId,
          chamberSlug: M1_OTHER_SLUG,
          chamberCustomDomain: null,
          role: "PRESIDENT",
          name: otherPres.name,
          email: otherPres.email,
          councilorId: null,
        },
      })
    ).token;
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "localhost",
      [CHAMBER_SLUG_HEADER]: M1_SLUG,
      [CHAMBER_SOURCE_HEADER]: "query",
    });
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { id: { in: [chamberId, otherChamberId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("1. Protocolo Digital gera PROT-YYYY-NNNN, detecta antecedência <48h (Art. 102) e isola tenant", async () => {
    mockState.cookieToken = secretaryToken;

    const res = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c1ProfileId,
        regime: "ORDINARY",
        summary: "Institui programa de incentivo à leitura nas escolas municipais.",
        fullText: "Art. 1º Fica instituído o programa de incentivo à leitura.",
      })
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.proposition.protocolNumber).toMatch(/^PROT-\d{4}-\d{4}$/);
    expect(data.protocolCheck.lateForNextSession).toBe(true); // 10h < 48h

    const movements = await prisma.propositionMovement.findMany({
      where: { propositionId: data.proposition.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0].description).toContain("lateForNextSession=true");

    // Isolamento: presidente da outra câmara não consegue listar proposições da M1
    mockState.cookieToken = otherPresidentToken;
    const crossRes = await getPropositions();
    expect(crossRes.status).toBe(403);
  });

  it("2. Triagem, entrega digital 24h e Despacho do Presidente (CLJRF sempre 1ª, prazos 10d/5d/20d)", async () => {
    // Protocolar 2 proposições: uma Ordinária de Orçamento (LDO -> 20d) e uma Urgência Simples (5d)
    mockState.cookieToken = secretaryToken;
    const ldoRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "PL_EXECUTIVE",
        origin: "EXECUTIVE",
        authorName: "Prefeitura Teste",
        regime: "ORDINARY",
        summary: "Dispõe sobre as Diretrizes Orçamentárias (LDO) para o exercício de 2027.",
        fullText: "Art. 1º Diretrizes orçamentárias.",
      })
    );
    const ldoProp = (await ldoRes.json()).proposition;

    // Triagem
    const triageRes = await patchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${ldoProp.id}`, "PATCH", {
        action: "TRIAGE",
      }),
      { params: Promise.resolve({ id: ldoProp.id }) }
    );
    expect(triageRes.status).toBe(200);
    expect((await triageRes.json()).proposition.status).toBe("TRIAGE");

    // Entrega digital 24h na sessão 72h
    const deliverRes = await postDeliverAgenda(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${futureSession72hId}/deliver-agenda`, "POST", {}),
      { params: Promise.resolve({ id: futureSession72hId }) }
    );
    expect(deliverRes.status).toBe(200);
    const deliverJson = await deliverRes.json();
    expect(deliverJson.deliveryCheck.onTime).toBe(true);

    // Despacho do Presidente pedindo CFO e CESAS — CLJRF deve ser incluída e vir em 1º lugar
    mockState.cookieToken = presidentToken;
    const dispatchRes = await dispatchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${ldoProp.id}/dispatch`, "POST", {
        committeeCodes: ["CESAS", "CFO"],
      }),
      { params: Promise.resolve({ id: ldoProp.id }) }
    );
    expect(dispatchRes.status).toBe(200);
    const dispatchJson = await dispatchRes.json();
    expect(dispatchJson.reviews[0].committee.code).toBe("CLJRF");
    expect(dispatchJson.reviews.map((r: { committee: { code: string } }) => r.committee.code)).toEqual([
      "CLJRF",
      "CFO",
      "CESAS",
    ]);

    // Prazo LDO = 20 dias
    const diffDays = Math.round(
      (new Date(dispatchJson.deadlineAt).getTime() -
        new Date(dispatchJson.proposition.dispatchedAt).getTime()) /
        (24 * 60 * 60 * 1000)
    );
    expect(diffDays).toBe(20);
  });

  it("3. Comissões: bloqueia Presidente (Art. 40 §2º), limite de 2 comissões (Art. 44 §2º) e alerta Art. 46 (3 consec. / 5 interc.)", async () => {
    mockState.cookieToken = presidentToken;

    // 1) Presidente não pode integrar Comissão Permanente
    const presJoinRes = await postCommitteeMember(
      makeJsonReq("http://localhost/api/legislativo/committees/members", "POST", {
        committeeId: cospaId,
        councilorId: presidentProfileId,
        role: "MEMBER",
      })
    );
    expect(presJoinRes.status).toBe(409);

    // 2) c1 já integra CLJRF e CFO (2 comissões); tentar 3ª deve falhar
    const thirdCommitteeRes = await postCommitteeMember(
      makeJsonReq("http://localhost/api/legislativo/committees/members", "POST", {
        committeeId: cospaId,
        councilorId: c1ProfileId,
        role: "MEMBER",
      })
    );
    expect(thirdCommitteeRes.status).toBe(409);

    // 3) c4 integra apenas CFO; pode ingressar em COSPA
    const validJoinRes = await postCommitteeMember(
      makeJsonReq("http://localhost/api/legislativo/committees/members", "POST", {
        committeeId: cospaId,
        councilorId: c4ProfileId,
        role: "MEMBER",
      })
    );
    expect(validJoinRes.status).toBe(201);

    // 4) Faltas Art. 46: 3 faltas consecutivas de c4 em COSPA disparam alerta
    for (let i = 1; i <= 3; i++) {
      const attRes = await postCommitteeAttendance(
        makeJsonReq("http://localhost/api/legislativo/committees/attendance", "POST", {
          committeeId: cospaId,
          councilorId: c4ProfileId,
          status: "ABSENT",
        })
      );
      expect(attRes.status).toBe(200);
      const attJson = await attRes.json();
      expect(attJson.dismissalAlertTriggered).toBe(i === 3);
    }

    const alerts = await prisma.pntpAlertNotification.findMany({
      where: { chamberId, sourceType: "COMMITTEE_DEADLINE" },
    });
    expect(alerts.some((a) => a.title.includes("Art. 46"))).toBe(true);
  });

  it("4. Voto individual em comissão: CLJRF unânime contrário arquiva (Art. 57 §1º), mas VETO não arquiva; CFO não gera UNCONSTITUTIONAL_UNANIMOUS", async () => {
    // Cria PL normal e despacha apenas para CLJRF e CFO
    mockState.cookieToken = secretaryToken;
    const plRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c4ProfileId,
        regime: "ORDINARY",
        summary: "Projeto com vício formal de iniciativa privativa do Executivo.",
        fullText: "Art. 1º Cria cargos no Poder Executivo Municipal.",
      })
    );
    const plId = (await plRes.json()).proposition.id;

    mockState.cookieToken = presidentToken;
    const dispRes = await dispatchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${plId}/dispatch`, "POST", {
        committeeCodes: ["CLJRF", "CFO"],
      }),
      { params: Promise.resolve({ id: plId }) }
    );
    const dispData = await dispRes.json();
    const cljrfReviewId = dispData.reviews.find(
      (r: { committee: { code: string } }) => r.committee.code === "CLJRF"
    ).id;
    const cfoReviewId = dispData.reviews.find(
      (r: { committee: { code: string } }) => r.committee.code === "CFO"
    ).id;

    // Voto unânime contrário na CFO NÃO pode gerar UNCONSTITUTIONAL_UNANIMOUS
    for (const tok of [c1Token, c2Token]) {
      mockState.cookieToken = tok;
      const vRes = await postCommitteeVote(
        makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${cfoReviewId}/vote`, "POST", {
          vote: "CONTRARY",
          justification: "Sem adequação orçamentária estimada.",
        }),
        { params: Promise.resolve({ reviewId: cfoReviewId }) }
      );
      expect(vRes.status).toBe(200);
      expect((await vRes.json()).archivedUnconstitutional).toBe(false);
    }

    // Todos os 3 membros da CLJRF votam CONTRARY -> UNCONSTITUTIONAL_UNANIMOUS -> ARCHIVED_UNCONSTITUTIONAL
    for (const [idx, tok] of [c1Token, c2Token, c3Token].entries()) {
      mockState.cookieToken = tok;
      const vRes = await postCommitteeVote(
        makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${cljrfReviewId}/vote`, "POST", {
          vote: "CONTRARY",
          justification: "Inconstitucional por vício de iniciativa (Art. 61 CF / LOM).",
        }),
        { params: Promise.resolve({ reviewId: cljrfReviewId }) }
      );
      expect(vRes.status).toBe(200);
      const vJson = await vRes.json();
      if (idx === 2) {
        expect(vJson.review.opinionResult).toBe("UNCONSTITUTIONAL_UNANIMOUS");
        expect(vJson.archivedUnconstitutional).toBe(true);
        expect(vJson.proposition.status).toBe("ARCHIVED_UNCONSTITUTIONAL");
      }
    }

    // Exceção VETO (Art. 57 §1º): mesmo com parecer contrário unânime da CLJRF, VETO NÃO pode ser arquivado
    mockState.cookieToken = secretaryToken;
    const vetoRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "VETO",
        origin: "EXECUTIVE",
        authorName: "Prefeito Municipal",
        regime: "ORDINARY",
        summary: "Veto Total ao Projeto de Lei nº 010/2026.",
        fullText: "Comunico veto total por contrariedade ao interesse público.",
      })
    );
    const vetoId = (await vetoRes.json()).proposition.id;

    mockState.cookieToken = presidentToken;
    const vetoDisp = await dispatchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${vetoId}/dispatch`, "POST", {
        committeeCodes: ["CLJRF"],
      }),
      { params: Promise.resolve({ id: vetoId }) }
    );
    const vetoCljrfReviewId = (await vetoDisp.json()).reviews[0].id;

    for (const [idx, tok] of [c1Token, c2Token, c3Token].entries()) {
      mockState.cookieToken = tok;
      const vRes = await postCommitteeVote(
        makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${vetoCljrfReviewId}/vote`, "POST", {
          vote: "CONTRARY",
          justification: "Parecer pela rejeição do veto e manutenção da lei.",
        }),
        { params: Promise.resolve({ reviewId: vetoCljrfReviewId }) }
      );
      const vJson = await vRes.json();
      if (idx === 2) {
        expect(vJson.archivedUnconstitutional).toBe(false);
        expect(vJson.proposition.status).toBe("READY_FOR_AGENDA");
      }
    }
  });

  it("5. Pedido de vista (+3d) bloqueado em Urgência/Emendas; Avocação após 48h (Art. 51 VII); Emendas 5d", async () => {
    // Proposição em Urgência Simples
    mockState.cookieToken = secretaryToken;
    const urgRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c1ProfileId,
        regime: "URGENCY_SIMPLE",
        summary: "Autoriza crédito especial de emergência para defesa civil.",
        fullText: "Art. 1º Fica aberto crédito adicional especial.",
      })
    );
    const urgPropId = (await urgRes.json()).proposition.id;

    mockState.cookieToken = presidentToken;
    const urgDisp = await dispatchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${urgPropId}/dispatch`, "POST", {
        committeeCodes: ["CLJRF"],
      }),
      { params: Promise.resolve({ id: urgPropId }) }
    );
    const urgReviewId = (await urgDisp.json()).reviews[0].id;

    // Vista bloqueada em urgência
    mockState.cookieToken = c1Token;
    const blockedViewRes = await postViewRequest(
      makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${urgReviewId}/view-request`, "POST", {}),
      { params: Promise.resolve({ reviewId: urgReviewId }) }
    );
    expect(blockedViewRes.status).toBe(400);

    // Proposição Ordinária para testar Vista (+3d), Emenda (5d) e Avocação (48h)
    mockState.cookieToken = secretaryToken;
    const ordRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c1ProfileId,
        regime: "ORDINARY",
        summary: "Institui a Semana Municipal do Meio Ambiente e Arborização.",
        fullText: "Art. 1º Fica instituída a Semana Municipal do Meio Ambiente.",
      })
    );
    const ordPropId = (await ordRes.json()).proposition.id;

    mockState.cookieToken = presidentToken;
    const ordDisp = await dispatchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${ordPropId}/dispatch`, "POST", {
        committeeCodes: ["CLJRF"],
      }),
      { params: Promise.resolve({ id: ordPropId }) }
    );
    const ordReviewId = (await ordDisp.json()).reviews[0].id;

    // Criar Emenda (prazo 5 dias, vista bloqueada)
    mockState.cookieToken = c2Token;
    const amendRes = await postAmendment(
      makeJsonReq("http://localhost/api/legislativo/amendments", "POST", {
        propositionId: ordPropId,
        type: "ADDITIVE",
        summary: "Inclui participação das escolas na arborização.",
        text: "Parágrafo único. As escolas municipais participarão com plantio de mudas.",
      })
    );
    expect(amendRes.status).toBe(201);
    const amendJson = await amendRes.json();
    expect(amendJson.urgencyDays).toBe(5);
    expect(amendJson.viewRequestBlocked).toBe(true);

    // Vista na apreciação de Emenda bloqueada
    const viewOnAmend = await postViewRequest(
      makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${ordReviewId}/view-request`, "POST", {
        amendmentId: amendJson.amendment.id,
      }),
      { params: Promise.resolve({ reviewId: ordReviewId }) }
    );
    expect(viewOnAmend.status).toBe(400);

    // Vista normal permitida (+3d)
    const viewOk = await postViewRequest(
      makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${ordReviewId}/view-request`, "POST", {}),
      { params: Promise.resolve({ reviewId: ordReviewId }) }
    );
    expect(viewOk.status).toBe(200);
    expect((await viewOk.json()).viewRequestDays).toBe(3);

    // Avocação antes de 48h deve falhar (409)
    mockState.cookieToken = presidentToken;
    const earlyAvocate = await postAvocate(
      makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${ordReviewId}/avocate`, "POST", {
        reason: "Tentativa precoce de avocação.",
      }),
      { params: Promise.resolve({ reviewId: ordReviewId }) }
    );
    expect(earlyAvocate.status).toBe(409);

    // Simula 50h decorridas na distribuição -> Avocação permitida (RI Art. 51 VII)
    await prisma.committeeReview.update({
      where: { id: ordReviewId },
      data: { assignedAt: new Date(Date.now() - 50 * 60 * 60 * 1000) },
    });
    const okAvocate = await postAvocate(
      makeJsonReq(`http://localhost/api/legislativo/committees/reviews/${ordReviewId}/avocate`, "POST", {
        reason: "Relator extrapolou 48h sem apresentar voto.",
        concludeWithOpinion: "FAVORABLE",
      }),
      { params: Promise.resolve({ reviewId: ordReviewId }) }
    );
    expect(okAvocate.status).toBe(200);
    expect((await okAvocate.json()).review.status).toBe("CONCLUDED");

    // Aprovar emenda em comissão
    mockState.cookieToken = c1Token;
    const patchAm = await patchAmendment(
      makeJsonReq(`http://localhost/api/legislativo/amendments/${amendJson.amendment.id}`, "PATCH", {
        status: "APPROVED",
        opinionNote: "Parecer favorável.",
      }),
      { params: Promise.resolve({ id: amendJson.amendment.id }) }
    );
    expect(patchAm.status).toBe(200);
  });

  it("6. Trava Regimental (409 + dispensa auditada), regra de 2 turnos (Art. 144 §1º) e interstício 10d de Emenda à LOM", async () => {
    // 1) Proposição com parecer pendente -> Trava Regimental bloqueia inclusão (409)
    mockState.cookieToken = secretaryToken;
    const backdated = new Date(Date.now() - 60 * 60 * 60 * 1000).toISOString();
    const lockedPropRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c1ProfileId,
        regime: "ORDINARY",
        summary: "Projeto sem parecer para validar Trava Regimental.",
        fullText: "Art. 1º Texto do projeto bloqueado.",
        protocolledAt: backdated,
      })
    );
    const lockedPropId = (await lockedPropRes.json()).proposition.id;

    mockState.cookieToken = presidentToken;
    await dispatchProposition(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${lockedPropId}/dispatch`, "POST", {
        committeeCodes: ["CLJRF"],
      }),
      { params: Promise.resolve({ id: lockedPropId }) }
    );

    const blockedAgenda = await postAgendaItem(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${futureSession72hId}/agenda`, "POST", {
        propositionId: lockedPropId,
      }),
      { params: Promise.resolve({ id: futureSession72hId }) }
    );
    expect(blockedAgenda.status).toBe(409);
    expect((await blockedAgenda.json()).pendingCommittees).toContain("CLJRF");

    // Secretária não pode destravar a trava (403)
    mockState.cookieToken = secretaryToken;
    const secOverride = await postAgendaItem(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${futureSession72hId}/agenda`, "POST", {
        propositionId: lockedPropId,
        bypassAgendaLock: true,
        overrideLegalBasis: "DISPENSATION_ART_55_56",
        overrideReason: "Tentativa indevida pela secretaria.",
      }),
      { params: Promise.resolve({ id: futureSession72hId }) }
    );
    expect(secOverride.status).toBe(403);

    // Presidente destrava com auditoria (DISPENSATION_ART_55_56)
    mockState.cookieToken = presidentToken;
    const presOverride = await postAgendaItem(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${futureSession72hId}/agenda`, "POST", {
        propositionId: lockedPropId,
        bypassAgendaLock: true,
        overrideLegalBasis: "DISPENSATION_ART_55_56",
        overrideReason: "Dispensa formal aprovada pelo Plenário nos termos do Art. 55–56.",
      }),
      { params: Promise.resolve({ id: futureSession72hId }) }
    );
    expect(presOverride.status).toBe(201);

    const bypassedProp = await prisma.proposition.findUniqueOrThrow({
      where: { id: lockedPropId },
    });
    expect(bypassedProp.agendaLockBypassed).toBe(true);
    expect(bypassedProp.agendaLockBypassAuditId).not.toBeNull();

    // Tentar incluir o 2º turno na MESMA sessão (Art. 144 §1º) deve falhar (409)
    const sameSession2ndTurn = await postAgendaItem(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${futureSession72hId}/agenda`, "POST", {
        propositionId: lockedPropId,
        turnNumber: 2,
      }),
      { params: Promise.resolve({ id: futureSession72hId }) }
    );
    expect(sameSession2ndTurn.status).toBe(409);

    // 2) EMENDA_LOM: exige TWO_THIRDS e interstício mínimo de 10 dias para 2º turno
    mockState.cookieToken = secretaryToken;
    const lomRes = await postProposition(
      makeJsonReq("http://localhost/api/legislativo/propositions", "POST", {
        type: "EMENDA_LOM",
        origin: "LEGISLATIVE",
        authorCouncilorId: c1ProfileId,
        regime: "ORDINARY",
        summary: "Proposta de Emenda à Lei Orgânica nº 01/2026.",
        fullText: "Art. 1º Altera o art. 47 da Lei Orgânica Municipal.",
        protocolledAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString(),
      })
    );
    const lomProp = (await lomRes.json()).proposition;
    expect(lomProp.quorumType).toBe("TWO_THIRDS");
    expect(lomProp.requiredTurns).toBe(2);

    // Simula 1º turno aprovado há 4 dias (< 10 dias de interstício)
    const sessTurn1 = await prisma.legislativeSession.create({
      data: {
        chamberId,
        number: 99,
        year: 2026,
        type: "EXTRAORDINARY",
        title: "Sessão 1º Turno LOM",
        scheduledAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
        status: "CLOSED",
      },
    });
    await prisma.proposition.update({
      where: { id: lomProp.id },
      data: {
        requiresCommitteeOpinion: false,
        completedTurns: 1,
        status: "APPROVED_FIRST_TURN",
      },
    });
    await prisma.sessionAgendaItem.create({
      data: {
        chamberId,
        sessionId: sessTurn1.id,
        propositionId: lomProp.id,
        orderIndex: 1,
        turnNumber: 1,
        discussionType: "FIRST_DISCUSSION",
        quorumType: "TWO_THIRDS",
        votingStatus: "PROCLAIMED",
        result: "APPROVED",
        proclaimedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
      },
    });

    // Tentar agendar 2º turno da EMENDA_LOM em sessão daqui a 3 dias (total 7 dias < 10d) -> 409!
    mockState.cookieToken = presidentToken;
    const lomEarlyTurn2 = await postAgendaItem(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${futureSession72hId}/agenda`, "POST", {
        propositionId: lomProp.id,
        turnNumber: 2,
      }),
      { params: Promise.resolve({ id: futureSession72hId }) }
    );
    expect(lomEarlyTurn2.status).toBe(409);

    // Sessão daqui a 12 dias (4 + 12 = 16d >= 10d) -> permitido!
    const sess12dRes = await postSession(
      makeJsonReq("http://localhost/api/legislativo/sessions", "POST", {
        type: "ORDINARY",
        title: "Sessão 2º Turno LOM (após interstício 10d)",
        scheduledAt: new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString(),
      })
    );
    const sess12dId = (await sess12dRes.json()).session.id;

    const lomOkTurn2 = await postAgendaItem(
      makeJsonReq(`http://localhost/api/legislativo/sessions/${sess12dId}/agenda`, "POST", {
        propositionId: lomProp.id,
        turnNumber: 2,
      }),
      { params: Promise.resolve({ id: sess12dId }) }
    );
    expect(lomOkTurn2.status).toBe(201);
  });

  it("7. Ata Semiautomática gera minuta, finaliza/publica na Dimensão 20, atualiza PNTP e emite SSE", async () => {
    mockState.cookieToken = secretaryToken;

    // Cria voto nominal no item pautado da sessão 72h para validar agregação completa na Ata
    const agendaItem = await prisma.sessionAgendaItem.findFirstOrThrow({
      where: { chamberId, sessionId: futureSession72hId },
    });
    await prisma.sessionAttendance.create({
      data: {
        chamberId,
        sessionId: futureSession72hId,
        councilorId: c1ProfileId,
        status: "PRESENT",
      },
    });
    await prisma.plenaryVote.create({
      data: {
        chamberId,
        agendaItemId: agendaItem.id,
        councilorId: c1ProfileId,
        vote: "YES",
        receiptHash: "hash-m1-test",
      },
    });

    const genRes = await postGenerateMinutes(
      makeJsonReq("http://localhost/api/legislativo/minutes/generate", "POST", {
        sessionId: futureSession72hId,
      })
    );
    expect(genRes.status).toBe(201);
    const minutes = (await genRes.json()).minutes;
    expect(minutes.status).toBe("DRAFT");
    expect(minutes.autoGeneratedContent).toContain("Ver. Teste 1: SIM");

    const receivedEvents: string[] = [];
    const unsub = subscribePlenaryEvents(chamberId, (evt) => {
      receivedEvents.push(evt.type);
    });

    const finRes = await postFinalizeMinutes(
      makeJsonReq(`http://localhost/api/legislativo/minutes/${minutes.id}/finalize`, "POST", {
        editedContent: `${minutes.autoGeneratedContent}\nConferida e publicada.`,
      }),
      { params: Promise.resolve({ id: minutes.id }) }
    );
    unsub();

    expect(finRes.status).toBe(200);
    const finJson = await finRes.json();
    expect(finJson.minutes.status).toBe("FINALIZED_PUBLISHED");
    expect(finJson.minutes.publishedAt).not.toBeNull();
    expect(finJson.pntpUpdatedCodes).toEqual(["20.3", "20.4", "20.6", "20.7", "20.9", "20.11"]);
    expect(receivedEvents).toContain("MINUTES_PUBLISHED");

    const updatedCriteria = await prisma.pntpCriterion.findMany({
      where: {
        chamberId,
        code: { in: ["20.3", "20.4", "20.6", "20.7", "20.9", "20.11"] },
      },
    });
    expect(updatedCriteria.every((c) => c.alertStatus === "GREEN" && c.isCompliant)).toBe(true);

    // Exportação PDF pesquisável da Ata
    const pdfRes = await exportMinutesDoc(
      makeJsonReq(`http://localhost/api/legislativo/minutes/${minutes.id}/export?format=pdf`, "GET"),
      { params: Promise.resolve({ id: minutes.id }) }
    );
    expect(pdfRes.status).toBe(200);
    const pdfText = Buffer.from(await pdfRes.arrayBuffer()).toString("latin1");
    expect(pdfText.startsWith("%PDF-1.4\n")).toBe(true);
  });

  it("8. Autógrafo, Sanção (cria LegislativeAct + Dim. 20.2/20.8), Veto (30d) e PDF Autógrafo", async () => {
    mockState.cookieToken = secretaryToken;

    const approvedProp = await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "PROT-2026-9901",
        number: 91,
        year: 2026,
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c1ProfileId,
        authorName: "Ver. Teste 1",
        summary: "Institui política municipal de transparência escolar.",
        fullText: "Art. 1º Fica instituída a política de transparência escolar.",
        status: "APPROVED",
        approvedAt: new Date(),
      },
    });

    // Autógrafo
    const autoRes = await postAutograph(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${approvedProp.id}/autograph`, "POST", {}),
      { params: Promise.resolve({ id: approvedProp.id }) }
    );
    expect(autoRes.status).toBe(200);
    const autoJson = await autoRes.json();
    expect(autoJson.proposition.status).toBe("SENT_FOR_SANCTION");
    expect(autoJson.proposition.autographNumber).toMatch(/^AUT-\d{4}-\d{4}$/);
    expect(autoJson.proposition.sanctionDeadlineAt).not.toBeNull();

    // PDF Autógrafo
    const autoPdf = await exportPropositionDoc(
      makeJsonReq(
        `http://localhost/api/legislativo/propositions/${approvedProp.id}/export?type=autograph&format=pdf`,
        "GET"
      ),
      { params: Promise.resolve({ id: approvedProp.id }) }
    );
    expect(autoPdf.status).toBe(200);
    expect(Buffer.from(await autoPdf.arrayBuffer()).toString("latin1").startsWith("%PDF-1.4\n")).toBe(
      true
    );

    // Sanção -> cria LegislativeAct e atualiza PNTP 20.2 / 20.8
    const sancRes = await postSanctionVeto(
      makeJsonReq(
        `http://localhost/api/legislativo/propositions/${approvedProp.id}/sanction-veto`,
        "POST",
        {
          outcome: "SANCTIONED",
          lawNumber: "Lei Ordinária nº 501/2026",
        }
      ),
      { params: Promise.resolve({ id: approvedProp.id }) }
    );
    expect(sancRes.status).toBe(200);
    const sancJson = await sancRes.json();
    expect(sancJson.proposition.status).toBe("SANCTIONED");
    expect(sancJson.legislativeAct.title).toBe("Lei Ordinária nº 501/2026");

    const crit202 = await prisma.pntpCriterion.findUniqueOrThrow({
      where: { chamberId_code: { chamberId, code: "20.2" } },
    });
    expect(crit202.alertStatus).toBe("GREEN");

    // Veto Total -> grava vetoReason e prazo de 30 dias para julgamento
    const vetoProp = await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "PROT-2026-9902",
        number: 92,
        year: 2026,
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorCouncilorId: c2ProfileId,
        authorName: "Ver. Teste 2",
        summary: "Projeto vetado pelo Executivo.",
        fullText: "Art. 1º Texto vetado.",
        status: "SENT_FOR_SANCTION",
        autographSentAt: new Date(),
      },
    });

    const vetoRes = await postSanctionVeto(
      makeJsonReq(`http://localhost/api/legislativo/propositions/${vetoProp.id}/sanction-veto`, "POST", {
        outcome: "VETOED_TOTAL",
        vetoReason: "Contrariedade à LRF por ausência de impacto orçamentário.",
      }),
      { params: Promise.resolve({ id: vetoProp.id }) }
    );
    expect(vetoRes.status).toBe(200);
    const vetoJson = await vetoRes.json();
    expect(vetoJson.proposition.status).toBe("VETOED_TOTAL");
    expect(vetoJson.proposition.vetoReason).toContain("LRF");
    expect(vetoJson.vetoJudgmentDeadlineAt).not.toBeNull();
  });
});

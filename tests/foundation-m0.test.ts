import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import { CHAMBER_HOST_HEADER, CHAMBER_SLUG_HEADER, CHAMBER_SOURCE_HEADER } from "@/lib/tenant-edge";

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
import { requireApiChamberContext } from "@/lib/api-auth";
import { exportDataset, parseSpreadsheetBuffer } from "@/lib/export";
import { renderQrCodeSvg } from "@/lib/qrcode";
import {
  computePlenaryQrBucket,
  generatePlenaryQrToken,
  publishPlenaryEvent,
  subscribePlenaryEvents,
  verifyPlenaryQrToken,
} from "@/lib/plenary-realtime";
import {
  calculatePntpSeverity,
  markPntpCriteriaUpdated,
  scanAndEscalateAlerts,
} from "@/lib/pntp-sync";
import { canAccessPath, getRequiredRolesForPath } from "@/lib/rbac";

const M0_CHAMBER_SLUG = "m0-foundation-test";
const M0_OTHER_SLUG = "m0-other-test";

describe("Milestone 0 — Exportação Zero-Dependência (CSV, XLSX, JSON, PDF 1.4)", () => {
  const columns = [
    { key: "empenho", header: "Empenho", width: 18 },
    { key: "creditor", header: "Credor", width: 32 },
    { key: "valor", header: "Valor (R$)", width: 16 },
    { key: "observacao", header: "Observação", width: 28 },
  ];

  const sampleRows = [
    {
      empenho: "EMP-2026-001",
      creditor: "Auto Posto Angicalense Ltda; Filial",
      valor: 1250.5,
      observacao: "Aquisição de combustível — março/2026",
    },
    {
      empenho: "EMP-2026-002",
      creditor: "Assessoria Contábil São João",
      valor: 4800,
      observacao: "",
    },
  ];

  it("gera CSV UTF-8 com BOM e ponto e vírgula e faz round-trip em parseSpreadsheetBuffer", () => {
    const res = exportDataset({
      format: "csv",
      title: "Despesas Públicas",
      chamberName: "Câmara Teste M0",
      updatedAtLabel: "10/04/2026 14:30",
      columns,
      rows: sampleRows,
      filtersSummary: "Exercício: 2026",
    });

    expect(res.contentType).toContain("text/csv");
    expect(res.buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);

    const parsed = parseSpreadsheetBuffer(res.buffer, "despesas.csv");
    expect(parsed.headers).toEqual(["Empenho", "Credor", "Valor (R$)", "Observação"]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]["Credor"]).toBe("Auto Posto Angicalense Ltda; Filial");
    expect(parsed.rows[0]["Observação"]).toBe("Aquisição de combustível — março/2026");
    expect(parsed.rows[1]["Valor (R$)"]).toBe("4800");
  });

  it("gera XLSX OOXML válido (magic bytes PK\\x03\\x04) e faz round-trip com acentos e células numéricas", () => {
    const res = exportDataset({
      format: "xlsx",
      title: "Folha de Pagamento",
      chamberName: "Câmara Teste M0",
      updatedAtLabel: "10/04/2026 14:30",
      columns,
      rows: sampleRows,
      filtersSummary: "Exercício: 2026",
    });

    expect(res.contentType).toContain("spreadsheetml.sheet");
    expect(res.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);

    const parsed = parseSpreadsheetBuffer(res.buffer, "folha.xlsx");
    expect(parsed.headers).toEqual(["Empenho", "Credor", "Valor (R$)", "Observação"]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]["Empenho"]).toBe("EMP-2026-001");
    expect(parsed.rows[0]["Credor"]).toBe("Auto Posto Angicalense Ltda; Filial");
    expect(parsed.rows[0]["Valor (R$)"]).toBe("1250.5");
    expect(parsed.rows[0]["Observação"]).toBe("Aquisição de combustível — março/2026");
    expect(parsed.rows[1]["Credor"]).toBe("Assessoria Contábil São João");
    expect(parsed.rows[1]["Observação"]).toBe("");
  });

  it("suporta CSV delimitado por vírgula com campos entre aspas e quebras de linha", () => {
    const csvText = 'Nome,Descricao,Valor\n"Maria, Silva","Texto com\nquebra de linha",350.00\n';
    const parsed = parseSpreadsheetBuffer(Buffer.from(csvText, "utf8"), "import.csv");
    expect(parsed.headers).toEqual(["Nome", "Descricao", "Valor"]);
    expect(parsed.rows[0]["Nome"]).toBe("Maria, Silva");
    expect(parsed.rows[0]["Descricao"]).toBe("Texto com\nquebra de linha");
    expect(parsed.rows[0]["Valor"]).toBe("350.00");
  });

  it("gera JSON estruturado com metadados de transparência", () => {
    const res = exportDataset({
      format: "json",
      title: "Duodécimos",
      chamberName: "Câmara Teste M0",
      updatedAtLabel: "10/04/2026",
      columns,
      rows: sampleRows,
      filtersSummary: "Ano: 2026",
    });

    const parsed = JSON.parse(res.buffer.toString("utf8"));
    expect(parsed.chamber).toBe("Câmara Teste M0");
    expect(parsed.lastRealUpdatedAt).toBe("10/04/2026");
    expect(parsed.count).toBe(2);
    expect(parsed.data).toHaveLength(2);
  });

  it("gera PDF 1.4 pesquisável válido (%PDF-1.4, Helvetica WinAnsi, xref, trailer e paginação)", () => {
    const manyRows = Array.from({ length: 45 }, (_, idx) => ({
      empenho: `EMP-2026-${String(idx + 1).padStart(3, "0")}`,
      creditor: `Fornecedor Municipal de Serviços nº ${idx + 1}`,
      valor: (idx + 1) * 150.25,
      observacao: "Pagamento em ordem cronológica conforme PNTP 9.4",
    }));

    const res = exportDataset({
      format: "pdf",
      title: "Ordem Cronológica de Pagamentos",
      chamberName: "Câmara Municipal de Angical do Piauí",
      updatedAtLabel: "10/04/2026 14:30",
      columns,
      rows: manyRows,
      filtersSummary: "Exercício: 2026",
    });

    expect(res.contentType).toBe("application/pdf");
    const pdfText = res.buffer.toString("latin1");
    expect(pdfText.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdfText).toContain("/BaseFont /Helvetica");
    expect(pdfText).toContain("/Encoding /WinAnsiEncoding");
    expect(pdfText).toContain("EMP-2026-001");
    expect(pdfText).toContain("EMP-2026-045");
    expect(pdfText).toContain("xref\n");
    expect(pdfText).toContain("trailer\n");
    expect(pdfText).toContain("%%EOF");
  });
});

describe("Milestone 0 — QR Code SVG & Tempo Real do Plenário", () => {
  it("gera SVG ISO/IEC 18004 válido para textos curtos e payloads de ~120 caracteres", () => {
    const shortSvg = renderQrCodeSvg("QR-ANGICAL-CMAP-0001", { size: 180 });
    expect(shortSvg).toContain("<svg ");
    expect(shortSvg).toContain('viewBox="0 0 ');
    expect(shortSvg).toContain("<path d=\"M");
    expect(shortSvg).toContain("</svg>");

    const longPayload =
      "CAMARA:session_abc1234567890:2948102:A1B2C3D4E5F6|CHECKIN|ANGICAL-PI|VERIFICACAO-ANTIFRAUDE-PLENARIO-2026";
    expect(longPayload.length).toBeGreaterThan(95);
    const longSvg = renderQrCodeSvg(longPayload, { size: 260, title: "QR Plenário" });
    expect(longSvg).toContain('aria-label="QR Plenário"');
    expect(longSvg).toContain("<path d=\"M");
  });

  it("valida token QR HMAC no bucket atual e dentro da janela de tolerância de 15s (bucket - 1)", () => {
    const rotationSeconds = 60;
    const sessionId = "sess-plenario-01";
    const qrSecret = "segredo-super-seguro-plenario";

    // Bucket 1000 inicia em 60_000_000 ms
    const bucket1000Start = 1000 * rotationSeconds * 1000;
    const bucket1001Start = 1001 * rotationSeconds * 1000;

    expect(computePlenaryQrBucket(bucket1000Start + 25_000, rotationSeconds)).toBe(1000);
    const tok1000 = generatePlenaryQrToken({
      sessionId,
      qrSecret,
      bucket: 1000,
      rotationSeconds,
    });

    // 1) Válido no bucket atual (tanto token completo quanto código curto)
    const validCurrent = verifyPlenaryQrToken({
      sessionId,
      qrSecret,
      tokenOrCode: tok1000.token,
      rotationSeconds,
      nowMs: bucket1000Start + 40_000,
    });
    expect(validCurrent).toEqual({ valid: true, matchedBucket: 1000, usedGraceWindow: false });

    const validShort = verifyPlenaryQrToken({
      sessionId,
      qrSecret,
      tokenOrCode: tok1000.shortCode,
      rotationSeconds,
      nowMs: bucket1000Start + 40_000,
    });
    expect(validShort).toEqual({ valid: true, matchedBucket: 1000, usedGraceWindow: false });

    // 2) Válido dentro de 15s após virada para bucket 1001
    const validGrace = verifyPlenaryQrToken({
      sessionId,
      qrSecret,
      tokenOrCode: tok1000.token,
      rotationSeconds,
      nowMs: bucket1001Start + 14_999,
    });
    expect(validGrace).toEqual({ valid: true, matchedBucket: 1000, usedGraceWindow: true });

    // 3) Rejeitado após 15s da virada
    const expiredAfterGrace = verifyPlenaryQrToken({
      sessionId,
      qrSecret,
      tokenOrCode: tok1000.token,
      rotationSeconds,
      nowMs: bucket1001Start + 15_001,
    });
    expect(expiredAfterGrace.valid).toBe(false);

    // 4) Rejeitado para outra sessão ou token adulterado
    const wrongSession = verifyPlenaryQrToken({
      sessionId: "sess-outra",
      qrSecret,
      tokenOrCode: tok1000.token,
      rotationSeconds,
      nowMs: bucket1000Start + 10_000,
    });
    expect(wrongSession.valid).toBe(false);

    const tampered = verifyPlenaryQrToken({
      sessionId,
      qrSecret,
      tokenOrCode: `${tok1000.token.slice(0, -1)}Z`,
      rotationSeconds,
      nowMs: bucket1000Start + 10_000,
    });
    expect(tampered.valid).toBe(false);
  });

  it("isola eventos pub/sub em plenary-realtime estritamente por chamberId", () => {
    const receivedA: string[] = [];
    const receivedB: string[] = [];

    const unsubA = subscribePlenaryEvents("chamber-A", (evt) => {
      receivedA.push(`${evt.type}:${evt.chamberId}`);
    });
    const unsubB = subscribePlenaryEvents("chamber-B", (evt) => {
      receivedB.push(`${evt.type}:${evt.chamberId}`);
    });

    publishPlenaryEvent({
      type: "VOTE_CAST",
      chamberId: "chamber-A",
      sessionId: "s-1",
      payload: { yesCount: 5 },
    });

    expect(receivedA).toEqual(["VOTE_CAST:chamber-A"]);
    expect(receivedB).toEqual([]);

    unsubA();
    unsubB();
  });
});

describe("Milestone 0 — Ordenação RBAC & Isolamento de API/PNTP Sync (PostgreSQL)", () => {
  let chamberId = "";
  let otherChamberId = "";
  let superAdminToken = "";
  let fleetManagerToken = "";
  let councilorToken = "";
  let otherPresidentToken = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [M0_CHAMBER_SLUG, M0_OTHER_SLUG] } },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: M0_CHAMBER_SLUG,
        name: "Câmara Teste M0",
        officialName: "Poder Legislativo Teste M0",
        cnpj: "11.111.111/0001-11",
        municipality: "Teste M0",
        state: "PI",
        address: "Centro",
        phone: "(86) 3111-1111",
        email: "contato@m0-test.pi.gov.br",
        dpoName: "DPO M0",
        dpoEmail: "dpo@m0-test.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: { discussaoPlMin: 10 },
          },
        },
      },
    });
    chamberId = chamber.id;

    const otherChamber = await prisma.chamber.create({
      data: {
        slug: M0_OTHER_SLUG,
        name: "Câmara Outra M0",
        officialName: "Poder Legislativo Outra M0",
        cnpj: "22.222.222/0001-22",
        municipality: "Outra M0",
        state: "PI",
        address: "Centro",
        phone: "(86) 3222-2222",
        email: "contato@m0-other.pi.gov.br",
        dpoName: "DPO Outra",
        dpoEmail: "dpo@m0-other.pi.gov.br",
        isActive: true,
      },
    });
    otherChamberId = otherChamber.id;

    const passwordHash = await hashPassword("TesteM0@2026");

    const superUser = await prisma.user.create({
      data: {
        chamberId,
        email: "super@m0-test.pi.gov.br",
        name: "Super M0",
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    superAdminToken = (
      await createUserSession({
        payload: {
          userId: superUser.id,
          chamberId,
          chamberSlug: M0_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "SUPER_ADMIN",
          name: superUser.name,
          email: superUser.email,
          councilorId: null,
        },
      })
    ).token;

    const fleetUser = await prisma.user.create({
      data: {
        chamberId,
        email: "frota@m0-test.pi.gov.br",
        name: "Gestor Frota M0",
        passwordHash,
        role: "ASSET_FLEET_MANAGER",
        isActive: true,
      },
    });
    fleetManagerToken = (
      await createUserSession({
        payload: {
          userId: fleetUser.id,
          chamberId,
          chamberSlug: M0_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "ASSET_FLEET_MANAGER",
          name: fleetUser.name,
          email: fleetUser.email,
          councilorId: null,
        },
      })
    ).token;

    const councilorUser = await prisma.user.create({
      data: {
        chamberId,
        email: "vereador@m0-test.pi.gov.br",
        name: "Vereador M0",
        passwordHash,
        role: "COUNCILOR",
        isActive: true,
      },
    });
    councilorToken = (
      await createUserSession({
        payload: {
          userId: councilorUser.id,
          chamberId,
          chamberSlug: M0_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "COUNCILOR",
          name: councilorUser.name,
          email: councilorUser.email,
          councilorId: null,
        },
      })
    ).token;

    const otherPres = await prisma.user.create({
      data: {
        chamberId: otherChamberId,
        email: "presidente@m0-other.pi.gov.br",
        name: "Presidente Outra M0",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });
    otherPresidentToken = (
      await createUserSession({
        payload: {
          userId: otherPres.id,
          chamberId: otherChamberId,
          chamberSlug: M0_OTHER_SLUG,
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
    mockState.requestHeaders = new Headers();
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { id: { in: [chamberId, otherChamberId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("ordena sub-rotas específicas antes de /dashboard em rbac.ts e mantém rotas públicas livres", () => {
    // Rotas públicas obrigatórias (PNTP 1.1 + TV)
    expect(getRequiredRolesForPath("/transparencia")).toBeNull();
    expect(getRequiredRolesForPath("/transparencia/despesas")).toBeNull();
    expect(getRequiredRolesForPath("/api/transparencia/export")).toBeNull();
    expect(getRequiredRolesForPath("/painel-tv")).toBeNull();
    expect(getRequiredRolesForPath("/api/plenario/tv")).toBeNull();
    expect(getRequiredRolesForPath("/api/plenario/stream")).toBeNull();
    expect(getRequiredRolesForPath("/mapa-do-site")).toBeNull();

    // Sub-rotas /dashboard/* NÃO podem cair no catch-all /dashboard para perfis não autorizados
    expect(canAccessPath("COUNCILOR", "/dashboard")).toBe(true);
    expect(canAccessPath("COUNCILOR", "/dashboard/patrimonio")).toBe(false);
    expect(canAccessPath("COUNCILOR", "/dashboard/combustivel")).toBe(false);
    expect(canAccessPath("COUNCILOR", "/dashboard/pntp")).toBe(false);
    expect(canAccessPath("COUNCILOR", "/dashboard/legislativo")).toBe(true);

    expect(canAccessPath("TRANSPARENCY_EDITOR", "/dashboard/legislativo")).toBe(false);
    expect(canAccessPath("TRANSPARENCY_EDITOR", "/api/legislativo/propositions")).toBe(false);
    expect(canAccessPath("TRANSPARENCY_EDITOR", "/dashboard/pntp")).toBe(true);

    expect(canAccessPath("ASSET_FLEET_MANAGER", "/dashboard/patrimonio")).toBe(true);
    expect(canAccessPath("ASSET_FLEET_MANAGER", "/api/patrimonio/assets")).toBe(true);
    expect(canAccessPath("ASSET_FLEET_MANAGER", "/dashboard/combustivel")).toBe(true);
    expect(canAccessPath("ASSET_FLEET_MANAGER", "/api/combustivel/logs")).toBe(true);

    expect(canAccessPath("COUNCILOR", "/api/plenario/vereador/checkin")).toBe(true);
    expect(canAccessPath("COUNCILOR", "/api/plenario/mesa/session")).toBe(false);
    expect(canAccessPath("LEGISLATIVE_SECRETARY", "/api/plenario/mesa/session")).toBe(true);
    expect(canAccessPath("LEGISLATIVE_SECRETARY", "/api/plenario/vereador/vote")).toBe(false);
  });

  it("requireApiChamberContext aplica fail-closed 404 até para SUPER_ADMIN em host desconhecido, além de 401/403", async () => {
    // 1. Host desconhecido -> 404 inclusive para SUPER_ADMIN
    mockState.cookieToken = superAdminToken;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "camara-inexistente.org",
      [CHAMBER_SOURCE_HEADER]: "custom_domain",
    });
    const res404 = await requireApiChamberContext("assets:manage");
    expect("errorResponse" in res404).toBe(true);
    if ("errorResponse" in res404) {
      expect(res404.errorResponse.status).toBe(404);
    }

    // 2. Sem sessão em Câmara válida -> 401
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "localhost",
      [CHAMBER_SLUG_HEADER]: M0_CHAMBER_SLUG,
      [CHAMBER_SOURCE_HEADER]: "query",
    });
    const res401 = await requireApiChamberContext();
    expect("errorResponse" in res401).toBe(true);
    if ("errorResponse" in res401) {
      expect(res401.errorResponse.status).toBe(401);
    }

    // 3. Sessão de outra Câmara -> 403
    mockState.cookieToken = otherPresidentToken;
    const resCrossTenant = await requireApiChamberContext();
    expect("errorResponse" in resCrossTenant).toBe(true);
    if ("errorResponse" in resCrossTenant) {
      expect(resCrossTenant.errorResponse.status).toBe(403);
    }

    // 4. Mesma Câmara mas sem permissão -> 403
    mockState.cookieToken = councilorToken;
    const resForbidden = await requireApiChamberContext("assets:manage");
    expect("errorResponse" in resForbidden).toBe(true);
    if ("errorResponse" in resForbidden) {
      expect(resForbidden.errorResponse.status).toBe(403);
    }

    // 5. Mesma Câmara com permissão válida -> contexto isolado
    mockState.cookieToken = fleetManagerToken;
    const resOk = await requireApiChamberContext("assets:manage");
    expect("errorResponse" in resOk).toBe(false);
    if (!("errorResponse" in resOk)) {
      expect(resOk.chamberId).toBe(chamberId);
      expect(resOk.session.role).toBe("ASSET_FLEET_MANAGER");
    }
  });

  it("calculatePntpSeverity, markPntpCriteriaUpdated e scanAndEscalateAlerts operam com isolamento por Câmara", async () => {
    const now = new Date("2026-04-10T12:00:00Z");
    expect(calculatePntpSeverity(new Date("2026-04-09T12:00:00Z"), 30, now)).toBe("RED");
    expect(calculatePntpSeverity(new Date("2026-04-12T12:00:00Z"), 30, now)).toBe("ORANGE");
    expect(calculatePntpSeverity(new Date("2026-04-18T12:00:00Z"), 30, now)).toBe("YELLOW");
    expect(calculatePntpSeverity(new Date("2026-04-28T12:00:00Z"), 30, now)).toBe("GREEN");

    // Cria critério vencido, comissão com prazo <= 48h e proposição com prazo de sanção vencido
    const crit = await prisma.pntpCriterion.create({
      data: {
        chamberId,
        code: "20.6",
        dimension: 20,
        dimensionName: "Atividades Finalísticas",
        title: "Atas das Sessões",
        level: "MANDATORY",
        routeSlug: "/transparencia/atas",
        slaDays: 30,
        ownerRole: "LEGISLATIVE_SECRETARY",
        ownerSector: "Secretaria Legislativa",
        lastRealUpdatedAt: new Date("2026-02-01T12:00:00Z"),
        nextDueAt: new Date("2026-03-03T12:00:00Z"),
        alertStatus: "GREEN",
        isCompliant: true,
      },
    });

    const committee = await prisma.committee.create({
      data: {
        chamberId,
        code: "CLJRF",
        name: "Comissão de Legislação e Justiça",
        isMandatoryFirst: true,
      },
    });

    const propUrgent = await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "M0-2026-001",
        number: 1,
        year: 2026,
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorName: "Vereador M0",
        summary: "Projeto teste prazo comissão",
        fullText: "Texto",
        status: "IN_COMMITTEES",
      },
    });

    await prisma.committeeReview.create({
      data: {
        chamberId,
        propositionId: propUrgent.id,
        committeeId: committee.id,
        deadlineAt: new Date(now.getTime() + 24 * 60 * 60 * 1000), // 24h restantes
        status: "IN_ANALYSIS",
      },
    });

    await prisma.proposition.create({
      data: {
        chamberId,
        protocolNumber: "M0-2026-002",
        number: 2,
        year: 2026,
        type: "PL_EXECUTIVE",
        origin: "EXECUTIVE",
        authorName: "Prefeitura",
        summary: "Projeto teste sanção vencida",
        fullText: "Texto",
        status: "SENT_FOR_SANCTION",
        sanctionDeadlineAt: new Date(now.getTime() - 2 * 60 * 60 * 1000), // Vencido há 2h
      },
    });

    const scan1 = await scanAndEscalateAlerts(chamberId, now);
    expect(scan1.alertsCreated).toBe(3);

    const updatedCritAfterScan = await prisma.pntpCriterion.findUniqueOrThrow({
      where: { id: crit.id },
    });
    expect(updatedCritAfterScan.alertStatus).toBe("RED");
    expect(updatedCritAfterScan.isCompliant).toBe(false);

    // Repetir o scan não pode duplicar alertas abertos
    const scan2 = await scanAndEscalateAlerts(chamberId, now);
    expect(scan2.alertsCreated).toBe(0);

    // markPntpCriteriaUpdated restaura GREEN e resolve o alerta do critério
    await markPntpCriteriaUpdated({
      chamberId,
      codes: ["20.6"],
      updatedAt: now,
    });

    const critRestored = await prisma.pntpCriterion.findUniqueOrThrow({
      where: { id: crit.id },
    });
    expect(critRestored.alertStatus).toBe("GREEN");
    expect(critRestored.isCompliant).toBe(true);
    expect(critRestored.lastRealUpdatedAt.toISOString()).toBe(now.toISOString());

    const openCritAlerts = await prisma.pntpAlertNotification.count({
      where: {
        chamberId,
        sourceType: "PNTP_CRITERION",
        sourceId: crit.id,
        resolvedAt: null,
      },
    });
    expect(openCritAlerts).toBe(0);
  });
});

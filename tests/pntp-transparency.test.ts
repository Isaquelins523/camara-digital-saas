import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import { CHAMBER_HOST_HEADER, CHAMBER_SLUG_HEADER, CHAMBER_SOURCE_HEADER } from "@/lib/tenant-edge";
import { exportDataset, parseSpreadsheetBuffer } from "@/lib/export";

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
import { calculatePntpDiamondScore } from "@/lib/pntp/score";
import { queryFrotaPublica, queryPatrimonioPublico } from "@/lib/pntp/queries";
import { GET as getBuscaRoute } from "@/app/api/transparencia/busca/route";
import { GET as getExportRoute } from "@/app/api/transparencia/export/route";
import { GET as getEsicRoute, POST as postEsicRoute } from "@/app/api/transparencia/esic/route";
import {
  GET as getOuvidoriaRoute,
  POST as postOuvidoriaRoute,
} from "@/app/api/transparencia/ouvidoria/route";
import { GET as getPntpScoreRoute } from "@/app/api/pntp/score/route";
import { POST as postNonOccurrenceRoute } from "@/app/api/pntp/non-occurrence/route";
import { POST as postImportRoute } from "@/app/api/pntp/import/route";
import { POST as postRespondEsicRoute } from "@/app/api/pntp/esic/[id]/respond/route";
import { POST as postRespondOuvRoute } from "@/app/api/pntp/ouvidoria/[id]/respond/route";
import { POST as postScanAlertsRoute } from "@/app/api/pntp/alerts/scan/route";

const M3_SLUG = "m3-pntp-test";
const M3_OTHER_SLUG = "m3-other-test";

function setChamberHeaders(slug: string) {
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
  });
}

describe("Milestone 3 — Transparência PNTP 2026 & Motor de Alertas (PostgreSQL)", () => {
  let chamberId = "";
  let otherChamberId = "";
  let editorToken = "";
  let internalControlToken = "";
  let councilorToken = "";
  let proc2026Id = "";
  let otherProcId = "";
  let crit31Id = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [M3_SLUG, M3_OTHER_SLUG] } },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: M3_SLUG,
        name: "Câmara Teste M3 PNTP",
        officialName: "Poder Legislativo Teste M3",
        cnpj: "33.333.333/0001-33",
        municipality: "Angical Teste",
        state: "PI",
        address: "Rua Central, 100",
        phone: "(86) 3333-3333",
        email: "contato@m3-test.pi.gov.br",
        dpoName: "DPO M3",
        dpoEmail: "dpo@m3-test.pi.gov.br",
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
        slug: M3_OTHER_SLUG,
        name: "Câmara Outra M3 Isolada",
        officialName: "Poder Legislativo Outro M3",
        cnpj: "44.444.444/0001-44",
        municipality: "Outro Município",
        state: "PI",
        address: "Rua B, 200",
        phone: "(86) 3444-4444",
        email: "contato@m3-other.pi.gov.br",
        dpoName: "DPO Outro",
        dpoEmail: "dpo@m3-other.pi.gov.br",
        isActive: true,
      },
    });
    otherChamberId = otherChamber.id;

    const passwordHash = await hashPassword("TesteM3@2026");

    const editorUser = await prisma.user.create({
      data: {
        chamberId,
        email: "editor@m3-test.pi.gov.br",
        name: "Editor Transparência M3",
        passwordHash,
        role: "TRANSPARENCY_EDITOR",
        isActive: true,
      },
    });
    editorToken = (
      await createUserSession({
        payload: {
          userId: editorUser.id,
          chamberId,
          chamberSlug: M3_SLUG,
          chamberCustomDomain: null,
          role: "TRANSPARENCY_EDITOR",
          name: editorUser.name,
          email: editorUser.email,
          councilorId: null,
        },
      })
    ).token;

    const icUser = await prisma.user.create({
      data: {
        chamberId,
        email: "controle@m3-test.pi.gov.br",
        name: "Controladora Interna M3",
        passwordHash,
        role: "INTERNAL_CONTROL",
        isActive: true,
      },
    });
    internalControlToken = (
      await createUserSession({
        payload: {
          userId: icUser.id,
          chamberId,
          chamberSlug: M3_SLUG,
          chamberCustomDomain: null,
          role: "INTERNAL_CONTROL",
          name: icUser.name,
          email: icUser.email,
          councilorId: null,
        },
      })
    ).token;

    const councilorUser = await prisma.user.create({
      data: {
        chamberId,
        email: "vereador@m3-test.pi.gov.br",
        name: "Vereador M3",
        passwordHash,
        role: "COUNCILOR",
        isActive: true,
        councilorProfile: {
          create: {
            chamberId,
            parliamentaryName: "Vereador João Orçamentário",
            party: "MDB",
            legislature: "2025-2028",
            mandateStart: new Date("2025-01-01T00:00:00Z"),
            mandateEnd: new Date("2028-12-31T23:59:59Z"),
          },
        },
      },
    });
    councilorToken = (
      await createUserSession({
        payload: {
          userId: councilorUser.id,
          chamberId,
          chamberSlug: M3_SLUG,
          chamberCustomDomain: null,
          role: "COUNCILOR",
          name: councilorUser.name,
          email: councilorUser.email,
          councilorId: null,
        },
      })
    ).token;

    // Critérios PNTP (7 Essenciais + 8.6 + 12.1 + 14.1 + 6.1 + 20.10)
    const now = new Date();
    const futureDue = new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000);
    const critDefs = [
      { code: "1.1", dim: 1, level: "ESSENTIAL" as const, allows: false, slug: "/transparencia" },
      { code: "1.2", dim: 1, level: "ESSENTIAL" as const, allows: false, slug: "/" },
      { code: "3.1", dim: 3, level: "ESSENTIAL" as const, allows: false, slug: "/transparencia/duodecimos" },
      { code: "4.1", dim: 4, level: "ESSENTIAL" as const, allows: false, slug: "/transparencia/despesas" },
      { code: "4.2", dim: 4, level: "ESSENTIAL" as const, allows: false, slug: "/transparencia/despesas" },
      { code: "4.3", dim: 4, level: "ESSENTIAL" as const, allows: false, slug: "/transparencia/despesas" },
      { code: "11.5", dim: 11, level: "ESSENTIAL" as const, allows: false, slug: "/transparencia/rgf" },
      { code: "6.1", dim: 6, level: "MANDATORY" as const, allows: false, slug: "/transparencia/pessoal" },
      { code: "8.6", dim: 8, level: "RECOMMENDED" as const, allows: true, slug: "/transparencia/pca" },
      { code: "12.1", dim: 12, level: "MANDATORY" as const, allows: false, slug: "/transparencia/esic" },
      { code: "14.1", dim: 14, level: "MANDATORY" as const, allows: false, slug: "/transparencia/ouvidoria" },
      { code: "20.10", dim: 20, level: "MANDATORY" as const, allows: true, slug: "/transparencia/cotas-parlamentares" },
    ];

    for (const c of critDefs) {
      const created = await prisma.pntpCriterion.create({
        data: {
          chamberId,
          code: c.code,
          dimension: c.dim,
          dimensionName: `Dimensão ${c.dim}`,
          title: `Critério ${c.code}`,
          level: c.level,
          routeSlug: c.slug,
          slaDays: 30,
          allowsNonOccurrence: c.allows,
          ownerRole: "TRANSPARENCY_EDITOR",
          ownerSector: "Transparência",
          lastRealUpdatedAt: now,
          nextDueAt: futureDue,
          alertStatus: "GREEN",
          isCompliant: true,
        },
      });
      if (c.code === "3.1") crit31Id = created.id;
    }

    // Licitação na Câmara M3 e outra na Câmara Isolada
    const proc2026 = await prisma.procurement.create({
      data: {
        chamberId,
        year: 2026,
        processNumber: "PE-M3-001/2026",
        modality: "PREGAO_ELETRONICO",
        object: "Licitação para contratação de serviços de tecnologia legislativa.",
        estimatedValue: new Prisma.Decimal("40000.00"),
        awardedValue: new Prisma.Decimal("38500.00"),
        winnerName: "Tech Câmara Ltda",
        status: "HOMOLOGATED",
        publishedAt: new Date("2026-01-15T10:00:00Z"),
      },
    });
    proc2026Id = proc2026.id;

    const otherProc = await prisma.procurement.create({
      data: {
        chamberId: otherChamberId,
        year: 2026,
        processNumber: "PE-OUTRO-999/2026",
        modality: "DISPENSA",
        object: "Licitação secreta de outra Câmara que nunca pode vazar.",
        estimatedValue: new Prisma.Decimal("99000.00"),
        winnerName: "Fornecedor Exclusivo Outra Câmara",
        status: "HOMOLOGATED",
        publishedAt: new Date("2026-01-15T10:00:00Z"),
      },
    });
    otherProcId = otherProc.id;

    // Série histórica 2023–2026 (Duodécimos, Despesas vinculadas, RGF)
    for (const yr of [2023, 2024, 2025, 2026]) {
      await prisma.duodecimoRevenue.create({
        data: {
          chamberId,
          year: yr,
          month: 12,
          expectedAmount: new Prisma.Decimal("100000.00"),
          receivedAmount: new Prisma.Decimal("100000.00"),
          expectedDate: new Date(Date.UTC(yr, 11, 20)),
          receivedDate: new Date(Date.UTC(yr, 11, 19)),
          transferDocument: `TED-${yr}-12`,
        },
      });

      await prisma.expense.create({
        data: {
          chamberId,
          year: yr,
          month: 11,
          empenhoNumber: `EMP-M3-${yr}-01`,
          empenhoDate: new Date(Date.UTC(yr, 10, 10)),
          creditorName: "Tech Câmara Ltda",
          creditorDocumentMasked: "12.345.678/0001-90",
          budgetFunction: "01 - Legislativa",
          budgetSubfunction: "031 - Ação Legislativa",
          budgetProgram: "0001 - Orçamentário Legislativo",
          budgetAction: "2001 - Manutenção",
          expenseElement: "3.3.90.40.00 - TI",
          fundingSource: "15000000 - Duodécimo",
          description: `Despesa de apoio orçamentário exercício ${yr}`,
          empenhadoAmount: new Prisma.Decimal("5000.00"),
          liquidadoAmount: new Prisma.Decimal("5000.00"),
          pagoAmount: new Prisma.Decimal("5000.00"),
          liquidationDate: new Date(Date.UTC(yr, 10, 15)),
          paymentDate: new Date(Date.UTC(yr, 10, 20)),
          chronologicalOrder: 1,
          procurementId: proc2026.id,
          status: "PAGO",
        },
      });

      await prisma.fiscalReport.create({
        data: {
          chamberId,
          type: "RGF",
          year: yr,
          periodLabel: `2º Semestre/${yr}`,
          title: `RGF ${yr}`,
          summary: `Relatório de Gestão Fiscal ${yr}`,
          totalPersonnelExpense: new Prisma.Decimal("500000.00"),
          netCurrentRevenuePercent: new Prisma.Decimal("3.50"),
          publishedAt: new Date(Date.UTC(yr, 11, 28)),
        },
      });
    }

    // Dados na outra Câmara para testar isolamento estrito
    await prisma.expense.create({
      data: {
        chamberId: otherChamberId,
        year: 2026,
        month: 3,
        empenhoNumber: "EMP-OUTRA-SECRETA-01",
        empenhoDate: new Date("2026-03-10T10:00:00Z"),
        creditorName: "Credor Sigiloso Outra Câmara",
        creditorDocumentMasked: "99.999.999/0001-99",
        budgetFunction: "01 - Legislativa",
        budgetSubfunction: "031",
        budgetProgram: "0001",
        budgetAction: "2001",
        expenseElement: "3.3.90.39.00",
        fundingSource: "15000000",
        description: "Orçamento exclusivo da outra Câmara",
        empenhadoAmount: new Prisma.Decimal("12000.00"),
        liquidadoAmount: new Prisma.Decimal("12000.00"),
        pagoAmount: new Prisma.Decimal("12000.00"),
        procurementId: otherProc.id,
        status: "PAGO",
      },
    });

    // Patrimônio (1 público e 1 privado) + Frota/Combustível
    await prisma.asset.createMany({
      data: [
        {
          chamberId,
          tombamentoNumber: "M3-PUB-001",
          qrCodeToken: "QR-M3-PUB-001",
          name: "Computador Plenário M3",
          category: "INFORMATICA",
          sector: "Plenário",
          responsibleName: "Secretaria",
          acquisitionDate: new Date("2025-02-01T00:00:00Z"),
          acquisitionValue: new Prisma.Decimal("4500.00"),
          currentBookValue: new Prisma.Decimal("4000.00"),
          isPublic: true,
        },
        {
          chamberId,
          tombamentoNumber: "M3-PRIV-002",
          qrCodeToken: "QR-M3-PRIV-002",
          name: "Equipamento Restrito Interno",
          category: "EQUIPAMENTO",
          sector: "TI",
          responsibleName: "TI",
          acquisitionDate: new Date("2025-02-01T00:00:00Z"),
          acquisitionValue: new Prisma.Decimal("2000.00"),
          currentBookValue: new Prisma.Decimal("1800.00"),
          isPublic: false,
        },
      ],
    });

    const veh = await prisma.vehicle.create({
      data: {
        chamberId,
        plate: "M3A-1020",
        brand: "Fiat",
        model: "Cronos",
        year: 2025,
        fuelType: "FLEX",
        tankCapacityLiters: 48,
        expectedMinKmPerLiter: 8,
        expectedMaxKmPerLiter: 15,
        currentOdometerKm: 12000,
        monthlyQuotaLiters: 250,
        department: "Presidência",
        isPublic: true,
      },
    });

    const drv = await prisma.driver.create({
      data: {
        chamberId,
        name: "Motorista M3",
        cpfMasked: "***.555.666-**",
        cnhNumber: "CNH-M3-001",
        cnhCategory: "B",
        cnhExpiresAt: new Date("2030-01-01T00:00:00Z"),
      },
    });

    await prisma.fuelLog.create({
      data: {
        chamberId,
        vehicleId: veh.id,
        driverId: drv.id,
        requisitionNumber: "REQ-M3-001",
        stationName: "Posto M3",
        fuelType: "GASOLINA",
        liters: 30,
        unitPrice: new Prisma.Decimal("6.100"),
        totalValue: new Prisma.Decimal("183.00"),
        odometerKm: 12000,
        fueledAt: new Date("2026-04-05T10:00:00Z"),
      },
    });
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();
    setChamberHeaders(M3_SLUG);
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { id: { in: [chamberId, otherChamberId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("calcula pontuação Selo Diamante (7/7 Essenciais + >= 95%) e rebaixa se 1 Essencial ficar RED", async () => {
    mockState.cookieToken = editorToken;

    const scoreRes = await getPntpScoreRoute();
    expect(scoreRes.status).toBe(200);
    const scorecard = await scoreRes.json();
    expect(scorecard.essentialsTotal).toBe(7);
    expect(scorecard.essentialsCompliant).toBe(7);
    expect(scorecard.overallScorePercent).toBeGreaterThanOrEqual(95);
    expect(scorecard.seal).toBe("DIAMANTE");
    expect(scorecard.isDiamondEligible).toBe(true);

    // Simula vencimento do Essencial 3.1 -> varredura deve rebaixar para SEM_SELO e criar alerta
    const pastDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    await prisma.pntpCriterion.update({
      where: { id: crit31Id },
      data: { lastRealUpdatedAt: pastDate, nextDueAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
    });

    const scanRes = await postScanAlertsRoute(
      new NextRequest("http://localhost/api/pntp/alerts/scan", { method: "POST" })
    );
    expect(scanRes.status).toBe(200);

    const degraded = await calculatePntpDiamondScore(chamberId);
    expect(degraded.essentialsCompliant).toBe(6);
    expect(degraded.seal).toBe("SEM_SELO");
    expect(degraded.isDiamondEligible).toBe(false);

    // Restaura 3.1 via importação de Duodécimos (abaixo) e revalida
    await prisma.pntpCriterion.update({
      where: { id: crit31Id },
      data: {
        lastRealUpdatedAt: new Date(),
        nextDueAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
        alertStatus: "GREEN",
        isCompliant: true,
      },
    });
  });

  it("bloqueia Declaração de Não Ocorrência em critérios Essenciais e no PCA 8.6 quando há licitações/contratos", async () => {
    mockState.cookieToken = internalControlToken;

    // 1) Bloqueia Essencial (3.1)
    const resEssential = await postNonOccurrenceRoute(
      new NextRequest("http://localhost/api/pntp/non-occurrence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criterionCode: "3.1",
          referencePeriod: "2026-04",
          year: 2026,
          justification: "Tentativa indevida de não ocorrência em critério essencial.",
        }),
      })
    );
    expect(resEssential.status).toBe(400);

    // 2) Bloqueia PCA (8.6) porque há Procurement no exercício 2026
    const resPca = await postNonOccurrenceRoute(
      new NextRequest("http://localhost/api/pntp/non-occurrence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criterionCode: "8.6",
          referencePeriod: "2026",
          year: 2026,
          justification: "Tentativa indevida de não ocorrência no PCA existindo licitação em 2026.",
        }),
      })
    );
    expect(resPca.status).toBe(400);
    const pcaErr = await resPca.json();
    expect(pcaErr.error).toContain("8.6");

    // 3) Permite em 20.10 (allowsNonOccurrence = true) com hash SHA-256 e AuditLog
    const resOk = await postNonOccurrenceRoute(
      new NextRequest("http://localhost/api/pntp/non-occurrence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criterionCode: "20.10",
          referencePeriod: "2026-04",
          year: 2026,
          justification: "Declaramos não haver verba indenizatória parlamentar na competência 04/2026.",
        }),
      })
    );
    expect(resOk.status).toBe(201);
    const okBody = await resOk.json();
    expect(okBody.declaration.documentHash).toHaveLength(64);

    // 4) Vereador sem permissão recebe 403
    mockState.cookieToken = councilorToken;
    const resForbidden = await postNonOccurrenceRoute(
      new NextRequest("http://localhost/api/pntp/non-occurrence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          criterionCode: "20.10",
          referencePeriod: "2026-05",
          year: 2026,
          justification: "Sem permissão RBAC para declarar.",
        }),
      })
    );
    expect(resForbidden.status).toBe(403);
  });

  it("executa busca global insensível a acentos/maiúsculas/plural (1.4) e isolada por chamberId", async () => {
    // "licitacoes" -> encontra "Licitação"
    const resLic = await getBuscaRoute(
      new NextRequest("http://localhost/api/transparencia/busca?q=licitacoes")
    );
    expect(resLic.status).toBe(200);
    const bodyLic = await resLic.json();
    expect(bodyLic.results.some((r: { title: string }) => r.title.includes("PE-M3-001/2026"))).toBe(
      true
    );
    expect(
      bodyLic.results.some((r: { title: string }) => r.title.includes("PE-OUTRO-999/2026"))
    ).toBe(false);

    // "orcamento" -> encontra "Orçamentário"
    const resOrc = await getBuscaRoute(
      new NextRequest("http://localhost/api/transparencia/busca?q=orcamento")
    );
    const bodyOrc = await resOrc.json();
    expect(
      bodyOrc.results.some((r: { title: string }) => r.title.includes("EMP-M3-2026-01"))
    ).toBe(true);
    expect(
      bodyOrc.results.some((r: { title: string }) => r.title.includes("EMP-OUTRA-SECRETA-01"))
    ).toBe(false);

    // "vereadores" -> encontra "Vereador"
    const resVer = await getBuscaRoute(
      new NextRequest("http://localhost/api/transparencia/busca?q=vereadores")
    );
    const bodyVer = await resVer.json();
    expect(
      bodyVer.results.some((r: { title: string }) => r.title.includes("Vereador João Orçamentário"))
    ).toBe(true);

    // Asset privado (isPublic: false) não aparece na busca pública
    const resPriv = await getBuscaRoute(
      new NextRequest("http://localhost/api/transparencia/busca?q=M3-PRIV-002")
    );
    const bodyPriv = await resPriv.json();
    expect(bodyPriv.results).toHaveLength(0);
  });

  it("importa XLSX/CSV validando procurementId obrigatório em despesas (4.3) e mascarando CPF em pessoal (6.1)", async () => {
    mockState.cookieToken = editorToken;

    // 1) Despesa SEM licitação -> bloqueada com 400
    const resMissingProc = await postImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset: "despesas",
          rows: [
            {
              year: 2026,
              month: 4,
              empenhoNumber: "EMP-SEM-PROC-01",
              creditorName: "Fornecedor X",
              creditorDocument: "11.111.111/0001-11",
              empenhadoAmount: "1500.00",
            },
          ],
        }),
      })
    );
    expect(resMissingProc.status).toBe(400);

    // 2) Despesa tentando vincular licitação de OUTRA Câmara -> bloqueada com 400
    const resCrossProc = await postImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset: "despesas",
          rows: [
            {
              year: 2026,
              month: 4,
              empenhoNumber: "EMP-CROSS-PROC-01",
              creditorName: "Fornecedor Y",
              creditorDocument: "11.111.111/0001-11",
              empenhadoAmount: "1500.00",
              procurementId: otherProcId,
            },
          ],
        }),
      })
    );
    expect(resCrossProc.status).toBe(400);

    // 3) Despesa válida em XLSX com processNumber da Câmara M3 -> sucesso e atualiza critérios 4.1–4.3
    const xlsxExport = exportDataset({
      format: "xlsx",
      title: "Import Despesas",
      chamberName: "M3",
      updatedAtLabel: "2026-04-10",
      columns: [
        { key: "ano", header: "Ano" },
        { key: "mes", header: "Mes" },
        { key: "empenho", header: "Empenho" },
        { key: "credor", header: "Credor" },
        { key: "cpfcnpj", header: "CNPJ" },
        { key: "processo", header: "Processo" },
        { key: "empenhado", header: "Empenhado" },
      ],
      rows: [
        {
          ano: 2026,
          mes: 4,
          empenho: "EMP-M3-IMPORT-01",
          credor: "Tech Câmara Ltda",
          cpfcnpj: "12.345.678/0001-90",
          processo: "PE-M3-001/2026",
          empenhado: 2400.75,
        },
      ],
    });

    const fdDesp = new FormData();
    fdDesp.append("dataset", "despesas");
    fdDesp.append(
      "file",
      new File([new Uint8Array(xlsxExport.buffer)], "despesas.xlsx", {
        type: xlsxExport.contentType,
      })
    );

    const resImportXlsx = await postImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        body: fdDesp,
      })
    );
    expect(resImportXlsx.status).toBe(200);
    const impDespBody = await resImportXlsx.json();
    expect(impDespBody.importedCount).toBe(1);
    expect(impDespBody.criteriaUpdated).toContain("4.3");

    const savedExpense = await prisma.expense.findUnique({
      where: {
        chamberId_empenhoNumber_year: {
          chamberId,
          empenhoNumber: "EMP-M3-IMPORT-01",
          year: 2026,
        },
      },
    });
    expect(savedExpense?.procurementId).toBe(proc2026Id);

    // 4) Folha de Pessoal via CSV com CPF bruto -> gravado com maskCpf (***.456.789-**)
    const csvPayroll =
      "Ano;Mes;Nome;CPF;Cargo;Vinculo;Setor;Bruto;Descontos;Liquido\n" +
      "2026;4;Maria Servidora M3;123.456.789-01;Analista Legislativo;EFETIVO;Secretaria;3500,00;450,00;3050,00\n";

    const resPayroll = await postImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset: "pessoal",
          csvText: csvPayroll,
          filename: "pessoal.csv",
        }),
      })
    );
    expect(resPayroll.status).toBe(200);

    const savedPayroll = await prisma.staffPayroll.findFirst({
      where: { chamberId, employeeName: "Maria Servidora M3" },
    });
    expect(savedPayroll?.cpfMasked).toBe("***.456.789-**");
  });

  it("mantém e-SIC (12.1) e Ouvidoria (14.1) estritamente separados com máscara LGPD e resposta autenticada", async () => {
    // 1) Envio público no e-SIC
    const resCreateEsic = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requesterName: "Cidadão Teste e-SIC",
          requesterEmail: "esic@cidadao.org",
          cpf: "12345678901",
          subject: "Solicitação de contrato vigente",
          description: "Gostaria de acessar a íntegra do contrato de tecnologia.",
        }),
      })
    );
    expect(resCreateEsic.status).toBe(201);
    const esicCreated = await resCreateEsic.json();
    expect(esicCreated.request.protocolNumber).toMatch(/^ESIC-\d{4}-0001-[0-9A-F]{6}$/);
    expect(esicCreated.request.requesterCpfMasked).toBe("***.456.789-**");

    // 2) Envio público anônimo na Ouvidoria
    const resCreateOuv = await postOuvidoriaRoute(
      new NextRequest("http://localhost/api/transparencia/ouvidoria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "SUGESTAO",
          isAnonymous: true,
          subject: "Melhoria na transmissão",
          description: "Sugestão anônima para legendas nas sessões plenárias.",
        }),
      })
    );
    expect(resCreateOuv.status).toBe(201);
    const ouvCreated = await resCreateOuv.json();
    expect(ouvCreated.manifestation.protocolNumber).toMatch(/^OUV-\d{4}-0001-[0-9A-F]{6}$/);

    // 3) Consulta sem protocolo NÃO expõe lista de cidadãos/PII
    const resEsicStats = await getEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic")
    );
    const esicStatsBody = await resEsicStats.json();
    expect(esicStatsBody.stats.total).toBe(1);
    expect(esicStatsBody.requests).toBeUndefined();

    // 4) Separação estrita: protocolo da Ouvidoria não é encontrado no e-SIC e vice-versa
    const resCross1 = await getEsicRoute(
      new NextRequest(
        `http://localhost/api/transparencia/esic?protocol=${ouvCreated.manifestation.protocolNumber}`
      )
    );
    expect(resCross1.status).toBe(404);

    const resCross2 = await getOuvidoriaRoute(
      new NextRequest(
        `http://localhost/api/transparencia/ouvidoria?protocol=${esicCreated.request.protocolNumber}`
      )
    );
    expect(resCross2.status).toBe(404);

    // 5) Resposta autenticada pelo Gestor de Transparência
    mockState.cookieToken = editorToken;
    const resRespEsic = await postRespondEsicRoute(
      new NextRequest(`http://localhost/api/pntp/esic/${esicCreated.request.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ANSWERED",
          responseText: "Contrato disponível na aba Fiscais de Contrato (PNTP 9.3).",
        }),
      }),
      { params: Promise.resolve({ id: esicCreated.request.id }) }
    );
    expect(resRespEsic.status).toBe(200);

    const resRespOuv = await postRespondOuvRoute(
      new NextRequest(
        `http://localhost/api/pntp/ouvidoria/${ouvCreated.manifestation.id}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "RESPONDED",
            responseText: "Sugestão encaminhada à equipe técnica de comunicação.",
          }),
        }
      ),
      { params: Promise.resolve({ id: ouvCreated.manifestation.id }) }
    );
    expect(resRespOuv.status).toBe(200);

    // Verifica que a consulta pública pelo protocolo retorna a resposta
    mockState.cookieToken = null;
    const resLookupEsic = await getEsicRoute(
      new NextRequest(
        `http://localhost/api/transparencia/esic?protocol=${esicCreated.request.protocolNumber}`
      )
    );
    const lookupBody = await resLookupEsic.json();
    expect(lookupBody.request.status).toBe("ANSWERED");
    expect(lookupBody.request.responseText).toContain("PNTP 9.3");
  });

  it("exporta CSV, XLSX, JSON e PDF respeitando filtros ativos e isolamento estrito por chamberId", async () => {
    // 1) JSON filtrado por year=2025
    const resJson = await getExportRoute(
      new NextRequest("http://localhost/api/transparencia/export?dataset=despesas&format=json&year=2025")
    );
    expect(resJson.status).toBe(200);
    const jsonData = JSON.parse(await resJson.text());
    expect(jsonData.chamber).toBe("Câmara Teste M3 PNTP");
    expect(jsonData.count).toBe(1);
    expect(jsonData.data[0].empenho).toBe("EMP-M3-2025-01");
    expect(JSON.stringify(jsonData)).not.toContain("EMP-OUTRA-SECRETA-01");

    // 2) XLSX round-trip
    const resXlsx = await getExportRoute(
      new NextRequest("http://localhost/api/transparencia/export?dataset=despesas&format=xlsx")
    );
    expect(resXlsx.status).toBe(200);
    const xlsxBuf = Buffer.from(await resXlsx.arrayBuffer());
    const parsedXlsx = parseSpreadsheetBuffer(xlsxBuf, "despesas.xlsx");
    expect(parsedXlsx.rows.some((r) => r["Empenho"] === "EMP-M3-2026-01")).toBe(true);
    expect(parsedXlsx.rows.some((r) => r["Empenho"] === "EMP-OUTRA-SECRETA-01")).toBe(false);

    // 3) PDF pesquisável
    const resPdf = await getExportRoute(
      new NextRequest("http://localhost/api/transparencia/export?dataset=duodecimos&format=pdf&year=2026")
    );
    expect(resPdf.status).toBe(200);
    const pdfText = Buffer.from(await resPdf.arrayBuffer()).toString("latin1");
    expect(pdfText.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdfText).toContain("12/2026");

    // 4) Host desconhecido -> 404 fail-closed
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "camara-inexistente.org",
      [CHAMBER_SOURCE_HEADER]: "custom_domain",
    });
    const res404 = await getExportRoute(
      new NextRequest("http://localhost/api/transparencia/export?dataset=despesas&format=csv")
    );
    expect(res404.status).toBe(404);
  });

  it("exibe apenas bens e veículos públicos em /transparencia/patrimonio e /transparencia/frota com timestamps reais", async () => {
    const pat = await queryPatrimonioPublico(chamberId, {});
    expect(pat.rows).toHaveLength(1);
    expect(pat.rows[0].tombamentoNumber).toBe("M3-PUB-001");

    const frota = await queryFrotaPublica(chamberId, {});
    expect(frota.vehicles).toHaveLength(1);
    expect(frota.monthlyTotals).toHaveLength(1);
    expect(frota.monthlyTotals[0].litersTotal).toBe(30);
    expect(frota.monthlyTotals[0].valueTotal).toBe(183);
  });
});

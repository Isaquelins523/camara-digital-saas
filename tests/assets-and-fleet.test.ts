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
import { calculateLinearDepreciation } from "@/lib/internal/depreciation";
import { GET as getAssets, POST as postAsset } from "@/app/api/patrimonio/assets/route";
import { POST as postDepreciate } from "@/app/api/patrimonio/assets/depreciate/route";
import { POST as postDispose } from "@/app/api/patrimonio/assets/[id]/dispose/route";
import { GET as getTransfers, POST as postTransfer } from "@/app/api/patrimonio/transfers/route";
import { GET as exportTrb } from "@/app/api/patrimonio/transfers/[id]/export/route";
import { POST as postInventory } from "@/app/api/patrimonio/inventory/route";
import { POST as postInventoryScan } from "@/app/api/patrimonio/inventory/scan/route";
import { POST as postVehicle } from "@/app/api/combustivel/vehicles/route";
import { PATCH as patchVehicle } from "@/app/api/combustivel/vehicles/[id]/route";
import { POST as postDriver } from "@/app/api/combustivel/drivers/route";
import { GET as getContracts } from "@/app/api/combustivel/contracts/route";
import { GET as getFuelLogs, POST as postFuelLog } from "@/app/api/combustivel/logs/route";
import { PATCH as patchFuelAlert } from "@/app/api/combustivel/alerts/[id]/route";

const M4_CHAMBER_SLUG = "m4-internal-test";
const M4_OTHER_SLUG = "m4-other-chamber-test";

function setChamberContext(slug: string, token: string) {
  mockState.cookieToken = token;
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
    "x-forwarded-for": "127.0.0.1",
  });
}

describe("Milestone 4 — Patrimônio & Combustível/Frota (MCASP, TRB, QR, Antifraude, Isolamento)", () => {
  let chamberAId = "";
  let chamberBId = "";
  let fleetManagerAToken = "";
  let councilorAToken = "";
  let fleetManagerAUserId = "";
  let fleetManagerBToken = "";

  let contractAId = "";
  let otherAssetId = "";
  let otherVehicleId = "";
  let otherDriverId = "";
  let otherAlertId = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [M4_CHAMBER_SLUG, M4_OTHER_SLUG] } },
    });

    const [chamberA, chamberB] = await Promise.all([
      prisma.chamber.create({
        data: {
          slug: M4_CHAMBER_SLUG,
          name: "Câmara Teste M4",
          officialName: "Poder Legislativo Teste M4",
          cnpj: "44.444.444/0001-44",
          municipality: "Teste M4",
          state: "PI",
          address: "Centro",
          phone: "(86) 3444-4444",
          email: "contato@m4-test.pi.gov.br",
          dpoName: "DPO M4",
          dpoEmail: "dpo@m4-test.pi.gov.br",
          isActive: true,
          regimentConfig: {
            create: {
              legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
              tribuneTimesJson: { discussaoPlMin: 10 },
            },
          },
        },
      }),
      prisma.chamber.create({
        data: {
          slug: M4_OTHER_SLUG,
          name: "Câmara Outra M4",
          officialName: "Poder Legislativo Outra M4",
          cnpj: "45.454.545/0001-45",
          municipality: "Outra M4",
          state: "PI",
          address: "Centro",
          phone: "(86) 3455-4545",
          email: "contato@m4-other.pi.gov.br",
          dpoName: "DPO Outra M4",
          dpoEmail: "dpo@m4-other.pi.gov.br",
          isActive: true,
        },
      }),
    ]);

    chamberAId = chamberA.id;
    chamberBId = chamberB.id;

    const passwordHash = await hashPassword("TesteM4@2026");

    const [managerA, councilorA, managerB] = await Promise.all([
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          email: "patrimonio@m4-test.pi.gov.br",
          name: "Marcos Gestor M4",
          cpfMasked: "***.111.222-**",
          passwordHash,
          role: "ASSET_FLEET_MANAGER",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          email: "vereador@m4-test.pi.gov.br",
          name: "Vereador M4",
          passwordHash,
          role: "COUNCILOR",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberBId,
          email: "patrimonio@m4-other.pi.gov.br",
          name: "Gestor Câmara B",
          passwordHash,
          role: "ASSET_FLEET_MANAGER",
          isActive: true,
        },
      }),
    ]);

    fleetManagerAUserId = managerA.id;

    fleetManagerAToken = (
      await createUserSession({
        payload: {
          userId: managerA.id,
          chamberId: chamberAId,
          chamberSlug: M4_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "ASSET_FLEET_MANAGER",
          name: managerA.name,
          email: managerA.email,
          councilorId: null,
        },
      })
    ).token;

    councilorAToken = (
      await createUserSession({
        payload: {
          userId: councilorA.id,
          chamberId: chamberAId,
          chamberSlug: M4_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "COUNCILOR",
          name: councilorA.name,
          email: councilorA.email,
          councilorId: null,
        },
      })
    ).token;

    fleetManagerBToken = (
      await createUserSession({
        payload: {
          userId: managerB.id,
          chamberId: chamberBId,
          chamberSlug: M4_OTHER_SLUG,
          chamberCustomDomain: null,
          role: "ASSET_FLEET_MANAGER",
          name: managerB.name,
          email: managerB.email,
          councilorId: null,
        },
      })
    ).token;

    // Contrato de combustível na Câmara A
    const contractA = await prisma.contract.create({
      data: {
        chamberId: chamberAId,
        year: 2026,
        contractNumber: "CT-COMB-2026-001",
        supplierName: "Auto Posto M4 Ltda",
        supplierDocumentMasked: "12.345.678/0001-90",
        object: "Fornecimento contínuo de combustíveis para frota oficial",
        totalValue: "5000.00",
        startDate: new Date("2026-01-01T00:00:00Z"),
        endDate: new Date("2026-12-31T23:59:59Z"),
        status: "ACTIVE",
        fiscalName: "Fiscal Frota M4",
        fiscalRole: "Controlador",
        fiscalAppointmentAct: "Portaria 01/2026",
      },
    });
    contractAId = contractA.id;

    // Recursos na Câmara B para validar isolamento multi-tenant
    const assetB = await prisma.asset.create({
      data: {
        chamberId: chamberBId,
        tombamentoNumber: "CMB-0001",
        qrCodeToken: "QR-M4-OTHER-CHAMBER-TEST-CMB-0001",
        name: "Notebook Câmara B",
        category: "INFORMATICA",
        assetType: "MOVEL",
        sector: "Gabinete B",
        responsibleName: "Gestor Câmara B",
        acquisitionDate: new Date("2025-01-10T00:00:00Z"),
        acquisitionValue: "4000.00",
        usefulLifeMonths: 48,
        residualValue: "400.00",
        currentBookValue: "3100.00",
        condition: "BOM",
      },
    });
    otherAssetId = assetB.id;

    const vehicleB = await prisma.vehicle.create({
      data: {
        chamberId: chamberBId,
        plate: "BBB-1B11",
        brand: "Fiat",
        model: "Cronos",
        year: 2024,
        fuelType: "FLEX",
        tankCapacityLiters: 48,
        expectedMinKmPerLiter: 10,
        expectedMaxKmPerLiter: 15,
        currentOdometerKm: 10000,
        monthlyQuotaLiters: 200,
        department: "Câmara B",
        status: "ACTIVE",
      },
    });
    otherVehicleId = vehicleB.id;

    const driverB = await prisma.driver.create({
      data: {
        chamberId: chamberBId,
        name: "Motorista Câmara B",
        cpfMasked: "***.888.999-**",
        cnhNumber: "9988776655",
        cnhCategory: "B",
        cnhExpiresAt: new Date("2029-12-31T00:00:00Z"),
        isActive: true,
      },
    });
    otherDriverId = driverB.id;

    const logB = await prisma.fuelLog.create({
      data: {
        chamberId: chamberBId,
        vehicleId: otherVehicleId,
        driverId: otherDriverId,
        requisitionNumber: "REQ-B-001",
        stationName: "Posto B",
        fuelType: "GASOLINA",
        liters: 40,
        unitPrice: "6.000",
        totalValue: "240.00",
        odometerKm: 10200,
        previousOdometerKm: 10000,
        distanceKm: 200,
        calculatedKmPerLiter: 5.0,
        hasAnomaly: true,
      },
    });
    const alertB = await prisma.fuelAlert.create({
      data: {
        chamberId: chamberBId,
        fuelLogId: logB.id,
        vehicleId: otherVehicleId,
        alertType: "OUT_OF_RANGE_KML",
        severity: "RED",
        description: "Alerta Câmara B",
      },
    });
    otherAlertId = alertB.id;
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { id: { in: [chamberAId, chamberBId].filter(Boolean) } },
    });
    await prisma.$disconnect();
  });

  it("calcula Depreciação Linear MCASP/NBC T SP com clamping rigoroso", () => {
    // 1. Caso normal: 12 meses decorridos
    const normal = calculateLinearDepreciation({
      acquisitionValue: 12000,
      residualValue: 1200,
      usefulLifeMonths: 60,
      acquisitionDate: new Date("2025-04-01T00:00:00Z"),
      referenceDate: new Date("2026-04-01T00:00:00Z"),
    });
    expect(normal.elapsedMonths).toBe(12);
    expect(normal.monthlyDepreciation).toBe(180);
    expect(normal.accumulatedDepreciation).toBe(2160);
    expect(normal.currentBookValue).toBe(9840);

    // 2. Clamping futuro (elapsedMonths >= 0)
    const future = calculateLinearDepreciation({
      acquisitionValue: 5000,
      residualValue: 500,
      usefulLifeMonths: 60,
      acquisitionDate: new Date("2027-01-01T00:00:00Z"),
      referenceDate: new Date("2026-04-01T00:00:00Z"),
    });
    expect(future.elapsedMonths).toBe(0);
    expect(future.currentBookValue).toBe(5000);

    // 3. Clamping acima da vida útil (nunca cai abaixo do valor residual)
    const fullyDepreciated = calculateLinearDepreciation({
      acquisitionValue: 10000,
      residualValue: 1000,
      usefulLifeMonths: 48,
      acquisitionDate: new Date("2018-01-01T00:00:00Z"),
      referenceDate: new Date("2026-04-01T00:00:00Z"),
    });
    expect(fullyDepreciated.cappedMonths).toBe(48);
    expect(fullyDepreciated.currentBookValue).toBe(1000);

    // 4. Vida útil inválida (<= 0)
    expect(() =>
      calculateLinearDepreciation({
        acquisitionValue: 1000,
        residualValue: 100,
        usefulLifeMonths: 0,
        acquisitionDate: new Date("2025-01-01T00:00:00Z"),
      })
    ).toThrow();
  });

  it("executa ciclo completo de Patrimônio: cadastro, QR SVG, depreciação, TRB, inventário, baixa (Laudo/BO) e bloqueio de TRB em baixado", async () => {
    setChamberContext(M4_CHAMBER_SLUG, fleetManagerAToken);

    // 1. Criar bem patrimonial (suportando tombamento, category MOVEL, locationSector, isPublic)
    const createRes = await postAsset(
      new Request("http://localhost/api/patrimonio/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetTag: "M4-0001",
          name: "Projetor Multimídia Plenário",
          category: "MOVEL",
          locationSector: "Plenário",
          responsibleName: "Ana Cláudia",
          acquisitionDate: "2025-01-01T00:00:00Z",
          acquisitionValue: 6000,
          residualValue: 600,
          usefulLifeMonths: 60,
          isPublic: true,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    const assetId = createdBody.asset.id as string;
    const qrToken = createdBody.asset.qrCodeToken as string;
    expect(createdBody.asset.tombamentoNumber).toBe("M4-0001");
    expect(qrToken).toBe("QR-M4-INTERNAL-TEST-M4-0001");
    expect(createdBody.asset.qrSvg).toContain("<svg");
    expect(createdBody.asset.qrSvg).not.toContain("<img");

    // 2. Buscar via QR Token
    const lookupRes = await getAssets(
      new Request(`http://localhost/api/patrimonio/assets?qrCodeToken=${encodeURIComponent(qrToken)}`)
    );
    expect(lookupRes.status).toBe(200);
    const lookupBody = await lookupRes.json();
    expect(lookupBody.assets).toHaveLength(1);
    expect(lookupBody.assets[0].id).toBe(assetId);

    // 3. Depreciação em lote via POST /api/patrimonio/assets/depreciate
    const depRes = await postDepreciate(
      new Request("http://localhost/api/patrimonio/assets/depreciate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId,
          referenceDate: "2026-01-01T00:00:00Z", // exatamente 12 meses = 6000 - 12 * 90 = 4920
        }),
      })
    );
    expect(depRes.status).toBe(200);
    const depBody = await depRes.json();
    expect(depBody.updatedCount).toBe(1);
    expect(depBody.results[0].currentBookValue).toBe(4920);

    // 4. Transferência TRB + atualização de setor/responsável + export PDF
    const trbRes = await postTransfer(
      new Request("http://localhost/api/patrimonio/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId,
          toSector: "Secretaria Legislativa",
          toResponsible: "João da Silva",
          reason: "Necessidade de apresentação nas comissões.",
        }),
      })
    );
    expect(trbRes.status).toBe(201);
    const trbBody = await trbRes.json();
    expect(trbBody.transfer.trbNumber).toMatch(/^TRB-\d{4}-0001$/);
    expect(trbBody.transfer.fromSector).toBe("Plenário");
    expect(trbBody.transfer.toSector).toBe("Secretaria Legislativa");
    expect(trbBody.asset.sector).toBe("Secretaria Legislativa");
    expect(trbBody.asset.responsibleName).toBe("João da Silva");

    const pdfTrbRes = await exportTrb(
      new Request(`http://localhost/api/patrimonio/transfers/${trbBody.transfer.id}/export?format=pdf`),
      { params: Promise.resolve({ id: trbBody.transfer.id }) }
    );
    expect(pdfTrbRes.status).toBe(200);
    const pdfBytes = Buffer.from(await pdfTrbRes.arrayBuffer());
    expect(pdfBytes.toString("latin1").startsWith("%PDF-1.4")).toBe(true);

    const trbListRes = await getTransfers(
      new Request(`http://localhost/api/patrimonio/transfers?assetId=${assetId}`)
    );
    expect(trbListRes.status).toBe(200);
    expect((await trbListRes.json()).transfers).toHaveLength(1);

    // 5. Inventário via QR Code (campanha + scan FOUND e DIVERGENT)
    const campRes = await postInventory(
      new Request("http://localhost/api/patrimonio/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: 2026, title: "Inventário Teste M4" }),
      })
    );
    expect(campRes.status).toBe(201);
    const campaignId = (await campRes.json()).campaign.id as string;

    const scanFoundRes = await postInventoryScan(
      new Request("http://localhost/api/patrimonio/inventory/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId,
          qrCodeToken: qrToken,
          status: "FOUND",
          observedCondition: "BOM",
        }),
      })
    );
    expect(scanFoundRes.status).toBe(201);
    const scanFoundBody = await scanFoundRes.json();
    expect(scanFoundBody.item.found).toBe(true);
    expect(scanFoundBody.item.scanStatus).toBe("FOUND");

    const scanDivRes = await postInventoryScan(
      new Request("http://localhost/api/patrimonio/inventory/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId,
          assetTag: "M4-0001",
          status: "DIVERGENT",
          observedCondition: "REGULAR",
          notes: "Lente necessita revisão",
        }),
      })
    );
    expect(scanDivRes.status).toBe(201);
    expect((await scanDivRes.json()).item.scanStatus).toBe("DIVERGENT");

    // 6. Baixa Patrimonial exige Laudo/BO
    const badDisposeRes = await postDispose(
      new Request(`http://localhost/api/patrimonio/assets/${assetId}/dispose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disposalReason: "Quebrado", disposalAct: "" }),
      }),
      { params: Promise.resolve({ id: assetId }) }
    );
    expect(badDisposeRes.status).toBe(400);

    const disposeRes = await postDispose(
      new Request(`http://localhost/api/patrimonio/assets/${assetId}/dispose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposalReason: "Placa-mãe queimada por surto elétrico sem reparo econômico.",
          disposalAct: "Laudo Técnico nº 012/2026",
        }),
      }),
      { params: Promise.resolve({ id: assetId }) }
    );
    expect(disposeRes.status).toBe(200);
    const disposedBody = await disposeRes.json();
    expect(disposedBody.asset.condition).toBe("BAIXADO");
    expect(disposedBody.asset.disposalDate).not.toBeNull();

    // 7. Transferência TRB DEVE ser bloqueada (409) em bem BAIXADO
    const blockedTrbRes = await postTransfer(
      new Request("http://localhost/api/patrimonio/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId,
          toSector: "Almoxarifado",
          toResponsible: "Marcos",
          reason: "Tentativa após baixa",
        }),
      })
    );
    expect(blockedTrbRes.status).toBe(409);

    // 8. Verifica AuditLog completo
    const audits = await prisma.auditLog.findMany({
      where: {
        chamberId: chamberAId,
        action: {
          in: [
            "ASSET_CREATED",
            "ASSET_DEPRECIATION_RUN",
            "ASSET_TRANSFER_TRB_CREATED",
            "INVENTORY_ITEM_CHECKED",
            "ASSET_DISPOSED",
          ],
        },
      },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        "ASSET_CREATED",
        "ASSET_DEPRECIATION_RUN",
        "ASSET_TRANSFER_TRB_CREATED",
        "INVENTORY_ITEM_CHECKED",
        "ASSET_DISPOSED",
      ])
    );
  });

  it("aplica travas antifraude de Frota & Combustível, calcula km/L, saldo contratual e sincroniza resolução de alertas", async () => {
    setChamberContext(M4_CHAMBER_SLUG, fleetManagerAToken);

    // 1. Cadastrar veículo ativo + motorista válido + motorista com CNH vencida + motorista homônimo ao gestor
    const vehRes = await postVehicle(
      new Request("http://localhost/api/combustivel/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plate: "M4A-1000",
          brand: "Toyota",
          model: "Corolla",
          year: 2025,
          fuelType: "FLEX",
          tankCapacityLiters: 50,
          expectedMinKmPerLiter: 10,
          expectedMaxKmPerLiter: 15,
          currentOdometerKm: 10000,
          monthlyQuotaLiters: 70,
          department: "Presidência",
          status: "ACTIVE",
        }),
      })
    );
    expect(vehRes.status).toBe(201);
    const vehicleId = (await vehRes.json()).vehicle.id as string;

    const validDrvRes = await postDriver(
      new Request("http://localhost/api/combustivel/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Carlos Motorista Oficial",
          cpf: "123.456.789-01",
          cnhNumber: "M4CNH001",
          cnhCategory: "B",
          cnhExpiresAt: "2030-01-01T00:00:00Z",
          isActive: true,
        }),
      })
    );
    expect(validDrvRes.status).toBe(201);
    const validDriverId = (await validDrvRes.json()).driver.id as string;

    const expiredDrvRes = await postDriver(
      new Request("http://localhost/api/combustivel/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Motorista CNH Vencida",
          cpf: "222.333.444-55",
          cnhNumber: "M4CNH002",
          cnhCategory: "B",
          cnhExpiresAt: "2020-01-01T00:00:00Z",
          isActive: true,
        }),
      })
    );
    expect(expiredDrvRes.status).toBe(201);
    const expiredDriverId = (await expiredDrvRes.json()).driver.id as string;

    const selfDrvRes = await postDriver(
      new Request("http://localhost/api/combustivel/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Marcos Gestor M4", // mesmo nome (e mesmo CPF mascarado) do gestor logado!
          cpfMasked: "***.111.222-**",
          cnhNumber: "M4CNH003",
          cnhCategory: "B",
          cnhExpiresAt: "2030-01-01T00:00:00Z",
          isActive: true,
        }),
      })
    );
    expect(selfDrvRes.status).toBe(201);
    const selfDriverId = (await selfDrvRes.json()).driver.id as string;

    // 2. Bloqueia perfil sem fleet:manage (403)
    setChamberContext(M4_CHAMBER_SLUG, councilorAToken);
    const forbiddenFuel = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: validDriverId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 30,
          unitPrice: 6.0,
          odometerKm: 10360,
        }),
      })
    );
    expect(forbiddenFuel.status).toBe(403);

    // Restaura sessão do gestor
    setChamberContext(M4_CHAMBER_SLUG, fleetManagerAToken);

    // 3. Bloqueia segregação de funções (gestor == motorista)
    const segregatedRes = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: selfDriverId,
          contractId: contractAId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 30,
          unitPrice: 6.0,
          odometerKm: 10360,
          fueledAt: "2026-04-08T15:00:00Z",
        }),
      })
    );
    expect(segregatedRes.status).toBe(400);

    // 4. Bloqueia CNH vencida
    const expiredCnhRes = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: expiredDriverId,
          contractId: contractAId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 30,
          unitPrice: 6.0,
          odometerKm: 10360,
          fueledAt: "2026-04-08T15:00:00Z",
        }),
      })
    );
    expect(expiredCnhRes.status).toBe(400);

    // 5. Bloqueia veículo em MAINTENANCE / INACTIVE
    await patchVehicle(
      new Request(`http://localhost/api/combustivel/vehicles/${vehicleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "MAINTENANCE" }),
      }),
      { params: Promise.resolve({ id: vehicleId }) }
    );

    const maintRes = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: validDriverId,
          contractId: contractAId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 30,
          unitPrice: 6.0,
          odometerKm: 10360,
          fueledAt: "2026-04-08T15:00:00Z",
        }),
      })
    );
    expect(maintRes.status).toBe(400);

    // Reativa veículo
    await patchVehicle(
      new Request(`http://localhost/api/combustivel/vehicles/${vehicleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      }),
      { params: Promise.resolve({ id: vehicleId }) }
    );

    // 6. Regressão de hodômetro -> HTTP 422 + AuditLog FUEL_ODOMETER_ROLLBACK_REJECTED
    const rollbackRes = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: validDriverId,
          contractId: contractAId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 30,
          unitPrice: 6.0,
          odometerKm: 9950,
          fueledAt: "2026-04-08T15:00:00Z",
        }),
      })
    );
    expect(rollbackRes.status).toBe(422);

    const rollbackAudit = await prisma.auditLog.findFirst({
      where: {
        chamberId: chamberAId,
        action: "FUEL_ODOMETER_ROLLBACK_REJECTED",
        entityId: vehicleId,
      },
    });
    expect(rollbackAudit).not.toBeNull();

    // 7. Abastecimento válido (quarta-feira, 30L, 360km -> 12.0 km/L, R$ 180,00)
    const okFuelRes = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: validDriverId,
          contractId: contractAId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 30,
          unitPrice: 6.0,
          odometerKm: 10360,
          fueledAt: "2026-04-08T15:00:00Z", // Quarta-feira
        }),
      })
    );
    expect(okFuelRes.status).toBe(201);
    const okBody = await okFuelRes.json();
    expect(okBody.fuelLog.distanceKm).toBe(360);
    expect(okBody.fuelLog.calculatedKmPerLiter).toBe(12);
    expect(okBody.alerts).toHaveLength(0);
    expect(okBody.contractBalance.remainingBalance).toBe(4820);

    // 8. Abastecimento com múltiplas anomalias:
    //    - Sábado 2026-04-11 (WEEKEND_FUELING)
    //    - 55L > tanque 50L (OVER_TANK_CAPACITY)
    //    - 30 + 55 = 85L > cota 70L (MONTHLY_QUOTA_EXCEEDED)
    //    - 10470 - 10360 = 110km / 55L = 2.0 km/L < 10.0 (OUT_OF_RANGE_KML)
    const anomalyRes = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          driverId: validDriverId,
          contractId: contractAId,
          stationName: "Posto M4",
          fuelType: "GASOLINA",
          liters: 55,
          unitPrice: 6.0,
          odometerKm: 10470,
          fueledAt: "2026-04-11T15:00:00Z", // Sábado
        }),
      })
    );
    expect(anomalyRes.status).toBe(201);
    const anomalyBody = await anomalyRes.json();
    expect(anomalyBody.fuelLog.hasAnomaly).toBe(true);
    const alertTypes = (anomalyBody.alerts as Array<{ alertType: string }>).map(
      (a) => a.alertType
    );
    expect(alertTypes).toEqual(
      expect.arrayContaining([
        "OVER_TANK_CAPACITY",
        "OUT_OF_RANGE_KML",
        "WEEKEND_FUELING",
        "MONTHLY_QUOTA_EXCEEDED",
      ])
    );
    expect(anomalyBody.contractBalance.remainingBalance).toBe(4490);

    // Verifica que PntpAlertNotification foi criado para cada alerta
    const firstAlertId = anomalyBody.alerts[0].id as string;
    const pntpNotifsBefore = await prisma.pntpAlertNotification.findMany({
      where: {
        chamberId: chamberAId,
        sourceType: "FUEL_ANOMALY",
        sourceId: firstAlertId,
        resolvedAt: null,
      },
    });
    expect(pntpNotifsBefore).toHaveLength(1);

    // 9. Resolver FuelAlert sincroniza PntpAlertNotification e grava AuditLog
    const resolveRes = await patchFuelAlert(
      new Request(`http://localhost/api/combustivel/alerts/${firstAlertId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resolvedNote: "Justificativa aceita pelo Controle Interno mediante ordem de serviço.",
        }),
      }),
      { params: Promise.resolve({ id: firstAlertId }) }
    );
    expect(resolveRes.status).toBe(200);
    const resolveBody = await resolveRes.json();
    expect(resolveBody.alert.resolved).toBe(true);
    expect(resolveBody.resolvedPntpNotifications).toBe(1);

    const pntpNotifAfter = await prisma.pntpAlertNotification.findFirstOrThrow({
      where: { chamberId: chamberAId, sourceId: firstAlertId },
    });
    expect(pntpNotifAfter.resolvedAt).not.toBeNull();

    const alertAudit = await prisma.auditLog.findFirst({
      where: {
        chamberId: chamberAId,
        userId: fleetManagerAUserId,
        action: "FUEL_ALERT_RESOLVED",
        entityId: firstAlertId,
      },
    });
    expect(alertAudit).not.toBeNull();

    // 10. Saldo contratual em GET /api/combustivel/contracts e logs
    const [contractsRes, logsRes] = await Promise.all([
      getContracts(),
      getFuelLogs(new Request("http://localhost/api/combustivel/logs?hasAnomaly=true")),
    ]);
    expect(contractsRes.status).toBe(200);
    const contractsData = await contractsRes.json();
    expect(contractsData.contracts[0].remainingBalance).toBe(4490);
    expect(logsRes.status).toBe(200);
    expect((await logsRes.json()).logs).toHaveLength(1);
  });

  it("impõe isolamento estrito por chamberId entre Câmaras distintas", async () => {
    // Sessão da Câmara A tentando operar sobre recursos da Câmara B
    setChamberContext(M4_CHAMBER_SLUG, fleetManagerAToken);

    const trbCross = await postTransfer(
      new Request("http://localhost/api/patrimonio/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId: otherAssetId,
          toSector: "Setor Invasor",
          toResponsible: "Outro",
          reason: "Teste isolamento",
        }),
      })
    );
    expect(trbCross.status).toBe(404);

    const disposeCross = await postDispose(
      new Request(`http://localhost/api/patrimonio/assets/${otherAssetId}/dispose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposalReason: "Tentativa cross-tenant",
          disposalAct: "BO 000",
        }),
      }),
      { params: Promise.resolve({ id: otherAssetId }) }
    );
    expect(disposeCross.status).toBe(404);

    const fuelCross = await postFuelLog(
      new Request("http://localhost/api/combustivel/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: otherVehicleId,
          driverId: otherDriverId,
          stationName: "Posto Invasor",
          fuelType: "GASOLINA",
          liters: 20,
          unitPrice: 6.0,
          odometerKm: 10500,
        }),
      })
    );
    expect(fuelCross.status).toBe(404);

    const alertCross = await patchFuelAlert(
      new Request(`http://localhost/api/combustivel/alerts/${otherAlertId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolvedNote: "Tentativa cross-tenant" }),
      }),
      { params: Promise.resolve({ id: otherAlertId }) }
    );
    expect(alertCross.status).toBe(404);

    // Sessão da Câmara A tentando acessar contexto da Câmara B via ?chamber=m4-other-chamber-test -> 403
    setChamberContext(M4_OTHER_SLUG, fleetManagerAToken);
    const wrongTenant = await getContracts();
    expect(wrongTenant.status).toBe(403);

    // Sessão legítima da Câmara B acessando Câmara B -> 200 (vê apenas seus próprios contratos, 0 da Câmara A)
    setChamberContext(M4_OTHER_SLUG, fleetManagerBToken);
    const okOther = await getContracts();
    expect(okOther.status).toBe(200);
    expect((await okOther.json()).contracts).toHaveLength(0);
  });
});

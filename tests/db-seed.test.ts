import { afterAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("Integração PostgreSQL — Seed Multi-Câmara Angical do Piauí-PI", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("possui Câmara modelo de Angical do Piauí-PI com parâmetros regimentais completos", async () => {
    const chamber = await prisma.chamber.findUnique({
      where: { slug: "angical-pi" },
      include: { regimentConfig: true },
    });

    expect(chamber).not.toBeNull();
    expect(chamber?.state).toBe("PI");
    expect(chamber?.regimentConfig?.councilorsCount).toBe(9);
    expect(chamber?.regimentConfig?.maxCommitteesPerCouncilor).toBe(2);
    expect(chamber?.regimentConfig?.presidentCanJoinCommittee).toBe(false);
    expect(chamber?.regimentConfig?.sessionDayOfWeek).toBe(5);
    expect(chamber?.regimentConfig?.sessionStartTime).toBe("19:00");
    expect(chamber?.regimentConfig?.committeeDeadlineOrdinaryDays).toBe(10);
    expect(chamber?.regimentConfig?.committeeDeadlineUrgencyDays).toBe(5);
    expect(chamber?.regimentConfig?.committeeDeadlineSpecialDays).toBe(20);
  });

  it("respeita rigorosamente a composição de 9 vereadores e 4 comissões (RI Art. 40 §2º e 44 §2º)", async () => {
    const chamber = await prisma.chamber.findUniqueOrThrow({ where: { slug: "angical-pi" } });

    const councilors = await prisma.councilorProfile.findMany({
      where: { chamberId: chamber.id, isActive: true },
      include: { committeeMemberships: { where: { isActive: true } } },
    });
    expect(councilors).toHaveLength(9);

    const president = councilors.find((c) => c.boardRole === "PRESIDENT");
    expect(president).toBeDefined();
    expect(president?.committeeMemberships).toHaveLength(0);

    for (const councilor of councilors) {
      expect(councilor.committeeMemberships.length).toBeLessThanOrEqual(2);
    }

    const committees = await prisma.committee.findMany({
      where: { chamberId: chamber.id, type: "PERMANENT", isActive: true },
      include: { members: { where: { isActive: true } } },
    });
    expect(committees).toHaveLength(4);
    expect(committees.map((c) => c.code).sort()).toEqual(["CESAS", "CFO", "CLJRF", "COSPA"]);
    for (const committee of committees) {
      expect(committee.members).toHaveLength(3);
    }
  });

  it("atende todos os 7 Critérios Essenciais PNTP 2026 com série histórica 2023–2026", async () => {
    const chamber = await prisma.chamber.findUniqueOrThrow({ where: { slug: "angical-pi" } });

    const essentials = await prisma.pntpCriterion.findMany({
      where: { chamberId: chamber.id, level: "ESSENTIAL" },
    });
    expect(essentials.map((e) => e.code).sort()).toEqual([
      "1.1",
      "1.2",
      "11.5",
      "3.1",
      "4.1",
      "4.2",
      "4.3",
    ]);

    const duodecimoYears = (
      await prisma.duodecimoRevenue.findMany({
        where: { chamberId: chamber.id },
        select: { year: true },
        distinct: ["year"],
      })
    )
      .map((r) => r.year)
      .sort();
    expect(duodecimoYears).toEqual([2023, 2024, 2025, 2026]);

    const rgfYears = (
      await prisma.fiscalReport.findMany({
        where: { chamberId: chamber.id, type: "RGF" },
        select: { year: true },
        distinct: ["year"],
      })
    )
      .map((r) => r.year)
      .sort();
    expect(rgfYears).toEqual([2023, 2024, 2025, 2026]);

    // Essencial 4.3: despesas vinculadas à licitação
    const expenses = await prisma.expense.findMany({ where: { chamberId: chamber.id } });
    expect(expenses.length).toBeGreaterThanOrEqual(6);
    expect(expenses.every((e) => e.procurementId !== null)).toBe(true);

    // 9.3: todos os contratos com fiscal designado
    const contracts = await prisma.contract.findMany({ where: { chamberId: chamber.id } });
    expect(contracts.length).toBeGreaterThanOrEqual(4);
    expect(contracts.every((c) => c.fiscalName.length > 0)).toBe(true);

    // Declaração de Não Ocorrência separada + e-SIC vs Ouvidoria separados
    const nonOcc = await prisma.nonOccurrenceDeclaration.findMany({
      where: { chamberId: chamber.id, criterionCode: "20.10" },
    });
    expect(nonOcc).toHaveLength(1);

    const esicCount = await prisma.esicRequest.count({ where: { chamberId: chamber.id } });
    const ouvCount = await prisma.ombudsmanManifestation.count({ where: { chamberId: chamber.id } });
    expect(esicCount).toBeGreaterThanOrEqual(1);
    expect(ouvCount).toBeGreaterThanOrEqual(1);
  });

  it("popula projetos, sessões/ata, patrimônio, frota/combustível e credenciais RBAC válidas", async () => {
    const chamber = await prisma.chamber.findUniqueOrThrow({ where: { slug: "angical-pi" } });

    const [propCount, sessionCount, assetCount, vehicleCount, fuelAlertCount, presidentUser] =
      await Promise.all([
        prisma.proposition.count({ where: { chamberId: chamber.id } }),
        prisma.legislativeSession.count({ where: { chamberId: chamber.id } }),
        prisma.asset.count({ where: { chamberId: chamber.id } }),
        prisma.vehicle.count({ where: { chamberId: chamber.id } }),
        prisma.fuelAlert.count({ where: { chamberId: chamber.id, resolved: false } }),
        prisma.user.findUnique({
          where: {
            chamberId_email: {
              chamberId: chamber.id,
              email: "presidente@camaraangical.pi.gov.br",
            },
          },
        }),
      ]);

    expect(propCount).toBeGreaterThanOrEqual(6);
    expect(sessionCount).toBeGreaterThanOrEqual(2);
    expect(assetCount).toBeGreaterThanOrEqual(8);
    expect(vehicleCount).toBeGreaterThanOrEqual(2);
    expect(fuelAlertCount).toBeGreaterThanOrEqual(1);
    expect(presidentUser).not.toBeNull();
    expect(await bcrypt.compare("Camara@2026", presidentUser!.passwordHash)).toBe(true);
  });
});

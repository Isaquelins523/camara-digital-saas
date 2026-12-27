import type { AlertSeverity, PntpLevel } from "@prisma/client";
import { assertChamberId, prisma } from "@/lib/prisma";
import { ESSENTIAL_CRITERION_CODES, HISTORICAL_YEARS } from "./catalog";

export type PntpSealLevel = "DIAMANTE" | "OURO" | "PRATA" | "SEM_SELO";

export interface PntpCriterionScoreItem {
  id: string;
  code: string;
  dimension: number;
  dimensionName: string;
  title: string;
  level: PntpLevel;
  routeSlug: string;
  slaDays: number;
  allowsNonOccurrence: boolean;
  ownerSector: string;
  lastRealUpdatedAt: Date;
  nextDueAt: Date;
  alertStatus: AlertSeverity;
  isCompliant: boolean;
  hasActiveNonOccurrence: boolean;
  breakdown: {
    availability: number; // max 30
    timeliness: number; // max 30
    history: number; // max 20
    exportReports: number; // max 10
    specificFilters: number; // max 10
  };
  totalScore: number; // 0..100
}

export interface PntpScorecard {
  chamberId: string;
  evaluatedAt: string;
  totalCriteria: number;
  essentialsTotal: number;
  essentialsCompliant: number;
  overallScorePercent: number;
  seal: PntpSealLevel;
  sealLabel: string;
  isDiamondEligible: boolean;
  openAlertsCount: number;
  trafficLightCounts: Record<AlertSeverity, number>;
  criteria: PntpCriterionScoreItem[];
}

export function resolvePntpSeal(
  overallScorePercent: number,
  essentialsCompliant: number,
  essentialsTotal: number
): { seal: PntpSealLevel; label: string; isDiamondEligible: boolean } {
  if (essentialsTotal === 0 || essentialsCompliant < essentialsTotal) {
    return {
      seal: "SEM_SELO",
      label: `Sem Selo (${essentialsCompliant}/${essentialsTotal} Essenciais conformes)`,
      isDiamondEligible: false,
    };
  }

  if (overallScorePercent >= 95) {
    return {
      seal: "DIAMANTE",
      label: "Selo Diamante (95%–100% + 7/7 Essenciais)",
      isDiamondEligible: true,
    };
  }
  if (overallScorePercent >= 85) {
    return {
      seal: "OURO",
      label: "Selo Ouro (85%–94,9% + 7/7 Essenciais)",
      isDiamondEligible: false,
    };
  }
  if (overallScorePercent >= 75) {
    return {
      seal: "PRATA",
      label: "Selo Prata (75%–84,9% + 7/7 Essenciais)",
      isDiamondEligible: false,
    };
  }

  return {
    seal: "SEM_SELO",
    label: "Abaixo do mínimo para Selo Prata (< 75%)",
    isDiamondEligible: false,
  };
}

export async function calculatePntpDiamondScore(
  chamberIdInput: string
): Promise<PntpScorecard> {
  const chamberId = assertChamberId(chamberIdInput);

  const [
    criteria,
    activeDeclarations,
    openAlertsCount,
    duodecimoYearsRaw,
    expenseYearsRaw,
    rgfYearsRaw,
    totalExpensesCount,
    unlinkedExpensesCount,
  ] = await Promise.all([
    prisma.pntpCriterion.findMany({
      where: { chamberId },
      orderBy: [{ dimension: "asc" }, { code: "asc" }],
    }),
    prisma.nonOccurrenceDeclaration.findMany({
      where: { chamberId, isActive: true },
      select: { criterionCode: true },
    }),
    prisma.pntpAlertNotification.count({
      where: { chamberId, resolvedAt: null },
    }),
    prisma.duodecimoRevenue.findMany({
      where: { chamberId, year: { in: [...HISTORICAL_YEARS] } },
      select: { year: true },
      distinct: ["year"],
    }),
    prisma.expense.findMany({
      where: { chamberId, year: { in: [...HISTORICAL_YEARS] } },
      select: { year: true },
      distinct: ["year"],
    }),
    prisma.fiscalReport.findMany({
      where: { chamberId, type: "RGF", year: { in: [...HISTORICAL_YEARS] } },
      select: { year: true },
      distinct: ["year"],
    }),
    prisma.expense.count({ where: { chamberId } }),
    prisma.expense.count({ where: { chamberId, procurementId: null } }),
  ]);

  const nonOccCodes = new Set(activeDeclarations.map((d) => d.criterionCode));
  const duodecimoYearCount = duodecimoYearsRaw.length;
  const expenseYearCount = expenseYearsRaw.length;
  const rgfYearCount = rgfYearsRaw.length;

  const trafficLightCounts: Record<AlertSeverity, number> = {
    GREEN: 0,
    YELLOW: 0,
    ORANGE: 0,
    RED: 0,
  };

  const items: PntpCriterionScoreItem[] = criteria.map((c) => {
    trafficLightCounts[c.alertStatus] += 1;

    const hasActiveNonOccurrence = nonOccCodes.has(c.code);

    // 1. Disponibilidade (30% — tudo ou nada)
    let available = true;
    if (c.code === "4.3" && totalExpensesCount > 0 && unlinkedExpensesCount > 0) {
      available = false;
    }
    const availability = available ? 30 : 0;

    // 2. Atualidade (30%)
    const timely = c.alertStatus !== "RED";
    const timeliness = timely ? 30 : 0;

    // 3. Série Histórica 2023-2026 (20%)
    let history = 20;
    if (c.code === "3.1") {
      history = Math.round((Math.min(4, duodecimoYearCount) / 4) * 20);
    } else if (c.code === "4.1" || c.code === "4.2" || c.code === "4.3") {
      history = Math.round((Math.min(4, expenseYearCount) / 4) * 20);
    } else if (c.code === "11.5") {
      history = Math.round((Math.min(4, rgfYearCount) / 4) * 20);
    }

    // 4. Gravação de Relatórios CSV/XLSX/JSON/PDF (10%)
    const exportReports = 10;

    // 5. Filtro de Pesquisa Específico (10%)
    const specificFilters = 10;

    const totalScore =
      availability + timeliness + history + exportReports + specificFilters;

    const effectiveCompliant =
      available && timely && c.isCompliant && totalScore >= 70;

    return {
      id: c.id,
      code: c.code,
      dimension: c.dimension,
      dimensionName: c.dimensionName,
      title: c.title,
      level: c.level,
      routeSlug: c.routeSlug,
      slaDays: c.slaDays,
      allowsNonOccurrence: c.allowsNonOccurrence,
      ownerSector: c.ownerSector,
      lastRealUpdatedAt: c.lastRealUpdatedAt,
      nextDueAt: c.nextDueAt,
      alertStatus: c.alertStatus,
      isCompliant: effectiveCompliant,
      hasActiveNonOccurrence,
      breakdown: {
        availability,
        timeliness,
        history,
        exportReports,
        specificFilters,
      },
      totalScore,
    };
  });

  const essentialItems = items.filter(
    (item) =>
      item.level === "ESSENTIAL" ||
      (ESSENTIAL_CRITERION_CODES as readonly string[]).includes(item.code)
  );
  const essentialsTotal = essentialItems.length;
  const essentialsCompliant = essentialItems.filter((i) => i.isCompliant).length;

  const overallScorePercent =
    items.length > 0
      ? Math.round(
          (items.reduce((acc, item) => acc + item.totalScore, 0) / items.length) *
            100
        ) / 100
      : 0;

  const resolvedSeal = resolvePntpSeal(
    overallScorePercent,
    essentialsCompliant,
    essentialsTotal
  );

  return {
    chamberId,
    evaluatedAt: new Date().toISOString(),
    totalCriteria: items.length,
    essentialsTotal,
    essentialsCompliant,
    overallScorePercent,
    seal: resolvedSeal.seal,
    sealLabel: resolvedSeal.label,
    isDiamondEligible: resolvedSeal.isDiamondEligible,
    openAlertsCount,
    trafficLightCounts,
    criteria: items,
  };
}

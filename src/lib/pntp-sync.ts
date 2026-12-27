import type { AlertSeverity, Prisma, PrismaClient } from "@prisma/client";
import { assertChamberId, prisma } from "./prisma";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const DEADLINE_ALERT_WINDOW_MS = 48 * MS_PER_HOUR;
const BUSINESS_DAYS_TO_CALENDAR_FACTOR = 7 / 5;

export type PrismaTxOrClient = PrismaClient | Prisma.TransactionClient;

/**
 * Calcula a severidade do semáforo PNTP conforme prazo de vencimento e SLA.
 * - Vencido (<= 0): RED
 * - Crítico (<= max(3, ceil(10% SLA)) dias): ORANGE
 * - Alerta (<= max(10, ceil(30% SLA)) dias): YELLOW
 * - Em dia: GREEN
 */
export function calculatePntpSeverity(
  nextDueAt: Date,
  slaDays: number,
  now: Date = new Date()
): AlertSeverity {
  const remainingMs = nextDueAt.getTime() - now.getTime();
  if (remainingMs <= 0) {
    return "RED";
  }

  const remainingDays = remainingMs / MS_PER_DAY;
  const orangeThresholdDays = Math.max(3, Math.ceil(slaDays * 0.1));
  if (remainingDays <= orangeThresholdDays) {
    return "ORANGE";
  }

  const yellowThresholdDays = Math.max(10, Math.ceil(slaDays * 0.3));
  if (remainingDays <= yellowThresholdDays) {
    return "YELLOW";
  }

  return "GREEN";
}

/**
 * Atualiza a data real de publicação de um ou mais critérios PNTP, recalcula `nextDueAt`,
 * restaura `alertStatus = GREEN` e encerra alertas abertos vinculados.
 */
export async function markPntpCriteriaUpdated(params: {
  chamberId: string;
  codes: string[];
  updatedAt?: Date;
  tx?: PrismaTxOrClient;
}) {
  const chamberId = assertChamberId(params.chamberId);
  const updatedAt = params.updatedAt ?? new Date();
  const db = params.tx ?? prisma;

  if (params.codes.length === 0) {
    return { updatedCount: 0, criterionIds: [] as string[] };
  }

  const criteria = await db.pntpCriterion.findMany({
    where: {
      chamberId,
      code: { in: params.codes },
    },
    select: {
      id: true,
      code: true,
      slaDays: true,
    },
  });

  if (criteria.length === 0) {
    return { updatedCount: 0, criterionIds: [] as string[] };
  }

  for (const criterion of criteria) {
    const nextDueAt = new Date(updatedAt.getTime() + criterion.slaDays * MS_PER_DAY);
    await db.pntpCriterion.update({
      where: { id: criterion.id },
      data: {
        lastRealUpdatedAt: updatedAt,
        nextDueAt,
        alertStatus: "GREEN",
        isCompliant: true,
      },
    });
  }

  const criterionIds = criteria.map((c) => c.id);
  await db.pntpAlertNotification.updateMany({
    where: {
      chamberId,
      sourceType: "PNTP_CRITERION",
      sourceId: { in: criterionIds },
      resolvedAt: null,
    },
    data: {
      resolvedAt: updatedAt,
    },
  });

  return {
    updatedCount: criteria.length,
    criterionIds,
  };
}

/**
 * Varre critérios PNTP, prazos de comissões e prazos de sanção/veto/contas/diário oficial,
 * recalculando severidades e gerando/escalonando notificações sem duplicar alertas abertos.
 */
export async function scanAndEscalateAlerts(chamberIdInput: string, now: Date = new Date()) {
  const chamberId = assertChamberId(chamberIdInput);

  const [regimentConfig, criteria, openAlerts, activeReviews, propositions] = await Promise.all([
    prisma.chamberRegimentConfig.findUnique({
      where: { chamberId },
      select: {
        mayorAccountsDeadlineDays: true,
        officialGazetteDeadlineDays: true,
      },
    }),
    prisma.pntpCriterion.findMany({
      where: { chamberId },
    }),
    prisma.pntpAlertNotification.findMany({
      where: { chamberId, resolvedAt: null },
      select: {
        id: true,
        sourceType: true,
        sourceId: true,
        severity: true,
      },
    }),
    prisma.committeeReview.findMany({
      where: {
        chamberId,
        status: { in: ["PENDING", "IN_ANALYSIS", "VIEW_REQUESTED", "OVERDUE"] },
      },
      include: {
        committee: { select: { code: true, name: true } },
        proposition: { select: { id: true, protocolNumber: true, number: true, year: true, type: true } },
      },
    }),
    prisma.proposition.findMany({
      where: {
        chamberId,
        OR: [
          { status: { in: ["SENT_FOR_SANCTION", "VETOED_PARTIAL", "VETOED_TOTAL"] } },
          {
            type: "CONTAS_PREFEITO",
            status: {
              notIn: [
                "APPROVED",
                "REJECTED",
                "PROMULGATED",
                "SANCTIONED",
                "ARCHIVED_UNCONSTITUTIONAL",
                "WITHDRAWN",
              ],
            },
          },
          {
            status: { in: ["APPROVED", "SANCTIONED", "PROMULGATED"] },
            publishedAt: null,
          },
        ],
      },
      select: {
        id: true,
        protocolNumber: true,
        type: true,
        status: true,
        sanctionDeadlineAt: true,
        vetoJudgmentDeadlineAt: true,
        readInExpedientAt: true,
        protocolledAt: true,
        approvedAt: true,
        sanctionedOrVetoedAt: true,
        publishedAt: true,
        updatedAt: true,
      },
    }),
  ]);

  const openAlertKeys = new Set(
    openAlerts.map((a) => `${a.sourceType}:${a.sourceId}:${a.severity}`)
  );

  let criteriaUpdated = 0;
  let alertsCreated = 0;
  let alertsResolved = 0;

  const newAlerts: Prisma.PntpAlertNotificationCreateManyInput[] = [];

  for (const criterion of criteria) {
    const severity = calculatePntpSeverity(criterion.nextDueAt, criterion.slaDays, now);
    const isCompliant = severity !== "RED";

    if (criterion.alertStatus !== severity || criterion.isCompliant !== isCompliant) {
      await prisma.pntpCriterion.update({
        where: { id: criterion.id },
        data: {
          alertStatus: severity,
          isCompliant,
        },
      });
      criteriaUpdated += 1;
    }

    if (severity === "GREEN") {
      const resolved = await prisma.pntpAlertNotification.updateMany({
        where: {
          chamberId,
          sourceType: "PNTP_CRITERION",
          sourceId: criterion.id,
          resolvedAt: null,
        },
        data: { resolvedAt: now },
      });
      alertsResolved += resolved.count;
      continue;
    }

    const key = `PNTP_CRITERION:${criterion.id}:${severity}`;
    if (!openAlertKeys.has(key)) {
      const escalated = severity === "ORANGE" || severity === "RED";
      const remainingDays = Math.ceil((criterion.nextDueAt.getTime() - now.getTime()) / MS_PER_DAY);
      newAlerts.push({
        chamberId,
        sourceType: "PNTP_CRITERION",
        sourceId: criterion.id,
        severity,
        title:
          severity === "RED"
            ? `Critério PNTP ${criterion.code} vencido`
            : `Prazo PNTP ${criterion.code} em atenção (${Math.max(0, remainingDays)}d restantes)`,
        message: `${criterion.title} (${criterion.ownerSector}) — SLA ${criterion.slaDays} dias.`,
        channel: "PANEL",
        recipientRole: criterion.ownerRole,
        escalatedToInternalControl: escalated,
      });
      openAlertKeys.add(key);
      alertsCreated += 1;
    }
  }

  for (const review of activeReviews) {
    const effectiveDeadline =
      review.status === "VIEW_REQUESTED" && review.viewDeadlineAt
        ? review.viewDeadlineAt
        : review.deadlineAt;
    const remainingMs = effectiveDeadline.getTime() - now.getTime();
    if (remainingMs > DEADLINE_ALERT_WINDOW_MS) continue;

    const isOverdue = remainingMs <= 0;
    const severity: AlertSeverity = isOverdue ? "RED" : "ORANGE";
    const key = `COMMITTEE_DEADLINE:${review.id}:${severity}`;

    if (!openAlertKeys.has(key)) {
      const hoursLeft = Math.max(0, Math.ceil(remainingMs / MS_PER_HOUR));
      newAlerts.push({
        chamberId,
        sourceType: "COMMITTEE_DEADLINE",
        sourceId: review.id,
        severity,
        title: isOverdue
          ? `Prazo vencido na comissão ${review.committee.code} — ${review.proposition.protocolNumber}`
          : `Prazo de comissão <= ${hoursLeft}h (${review.committee.code}) — ${review.proposition.protocolNumber}`,
        message: `Parecer da ${review.committee.name} para ${review.proposition.protocolNumber} ${
          isOverdue ? "encontra-se vencido" : `vence em até ${hoursLeft}h`
        }. Sujeito a avocação ou dispensa pelo Plenário.`,
        channel: "PANEL",
        recipientRole: "COUNCILOR",
        escalatedToInternalControl: isOverdue,
      });
      openAlertKeys.add(key);
      alertsCreated += 1;
    }
  }

  const mayorAccountsDays = regimentConfig?.mayorAccountsDeadlineDays ?? 90;
  const gazetteDays = regimentConfig?.officialGazetteDeadlineDays ?? 10;

  for (const prop of propositions) {
    const deadlineChecks: Array<{
      idSuffix: string;
      deadline: Date | null;
      label: string;
      recipientRole: "PRESIDENT" | "LEGISLATIVE_SECRETARY";
    }> = [];

    if (prop.status === "SENT_FOR_SANCTION" && prop.sanctionDeadlineAt) {
      deadlineChecks.push({
        idSuffix: "sanction",
        deadline: prop.sanctionDeadlineAt,
        label: `Prazo de sanção/veto do Executivo (${prop.protocolNumber})`,
        recipientRole: "PRESIDENT",
      });
    }

    if (
      (prop.status === "VETOED_PARTIAL" || prop.status === "VETOED_TOTAL") &&
      prop.vetoJudgmentDeadlineAt
    ) {
      deadlineChecks.push({
        idSuffix: "veto",
        deadline: prop.vetoJudgmentDeadlineAt,
        label: `Prazo de julgamento de veto em Plenário (${prop.protocolNumber})`,
        recipientRole: "PRESIDENT",
      });
    }

    if (prop.type === "CONTAS_PREFEITO") {
      const base = prop.readInExpedientAt ?? prop.protocolledAt;
      deadlineChecks.push({
        idSuffix: "accounts",
        deadline: new Date(base.getTime() + mayorAccountsDays * MS_PER_DAY),
        label: `Prazo legal de julgamento das Contas do Prefeito (${prop.protocolNumber})`,
        recipientRole: "PRESIDENT",
      });
    }

    if (
      (prop.status === "APPROVED" || prop.status === "SANCTIONED" || prop.status === "PROMULGATED") &&
      !prop.publishedAt
    ) {
      const base = prop.sanctionedOrVetoedAt ?? prop.approvedAt ?? prop.updatedAt;
      const estimatedCalendarDays = Math.ceil(gazetteDays * BUSINESS_DAYS_TO_CALENDAR_FACTOR);
      deadlineChecks.push({
        idSuffix: "gazette",
        deadline: new Date(base.getTime() + estimatedCalendarDays * MS_PER_DAY),
        label: `Publicação no Diário Oficial pendente (${prop.protocolNumber})`,
        recipientRole: "LEGISLATIVE_SECRETARY",
      });
    }

    for (const check of deadlineChecks) {
      if (!check.deadline) continue;
      const remainingMs = check.deadline.getTime() - now.getTime();
      if (remainingMs > DEADLINE_ALERT_WINDOW_MS) continue;

      const isOverdue = remainingMs <= 0;
      const severity: AlertSeverity = isOverdue ? "RED" : "ORANGE";
      const sourceId = `${prop.id}:${check.idSuffix}`;
      const key = `SANCTION_VETO:${sourceId}:${severity}`;

      if (!openAlertKeys.has(key)) {
        const hoursLeft = Math.max(0, Math.ceil(remainingMs / MS_PER_HOUR));
        newAlerts.push({
          chamberId,
          sourceType: "SANCTION_VETO",
          sourceId,
          severity,
          title: isOverdue
            ? `${check.label} — PRAZO VENCIDO`
            : `${check.label} — vence em ${hoursLeft}h`,
          message: isOverdue
            ? `${check.label} encontra-se vencido. Verifique providências regimentais e registro na transparência.`
            : `${check.label} vence em até ${hoursLeft}h.`,
          channel: "PANEL",
          recipientRole: check.recipientRole,
          escalatedToInternalControl: true,
        });
        openAlertKeys.add(key);
        alertsCreated += 1;
      }
    }
  }

  if (newAlerts.length > 0) {
    await prisma.pntpAlertNotification.createMany({
      data: newAlerts,
    });
  }

  return {
    criteriaUpdated,
    alertsCreated,
    alertsResolved,
  };
}

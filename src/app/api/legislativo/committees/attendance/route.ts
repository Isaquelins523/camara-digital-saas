import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

const attendanceSchema = z.object({
  committeeId: z.string().min(1),
  councilorId: z.string().min(1),
  status: z.enum(["PRESENT", "ABSENT", "JUSTIFIED"]),
  meetingDate: z.string().datetime().optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  if (
    !hasPermission(ctx.session.role, "legislative:committee_vote") &&
    !hasPermission(ctx.session.role, "legislative:agenda_manage")
  ) {
    return NextResponse.json(
      { error: "Permissão insuficiente para registrar presença em comissão." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = attendanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados de presença em comissão inválidos." },
      { status: 400 }
    );
  }

  const { committeeId, councilorId, status, notes } = parsed.data;
  const [membership, config] = await Promise.all([
    prisma.committeeMember.findFirst({
      where: {
        chamberId: ctx.chamberId,
        committeeId,
        councilorId,
        isActive: true,
      },
      include: {
        committee: { select: { id: true, code: true, name: true } },
        councilor: { select: { id: true, parliamentaryName: true } },
      },
    }),
    getChamberRegimentConfig(ctx.chamberId),
  ]);

  if (!membership) {
    return NextResponse.json(
      { error: "Membro ativo não encontrado nesta comissão/Câmara." },
      { status: 404 }
    );
  }

  const nextConsecutive =
    status === "ABSENT"
      ? membership.consecutiveAbsences + 1
      : status === "PRESENT"
      ? 0
      : membership.consecutiveAbsences;

  const nextIntercalated =
    status === "ABSENT"
      ? membership.intercalatedAbsences + 1
      : membership.intercalatedAbsences;

  const updated = await prisma.committeeMember.update({
    where: { id: membership.id },
    data: {
      consecutiveAbsences: nextConsecutive,
      intercalatedAbsences: nextIntercalated,
    },
  });

  const consecutiveAlert =
    nextConsecutive >= config.committeeAbsenceDismissalConsecutive;
  const intercalatedAlert =
    nextIntercalated >= config.committeeAbsenceDismissalIntercalated;
  const dismissalAlertTriggered = consecutiveAlert || intercalatedAlert;

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "COMMITTEE_ATTENDANCE_RECORDED",
    entityType: "CommitteeMember",
    entityId: membership.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      committeeCode: membership.committee.code,
      councilorId,
      status,
      consecutiveAbsences: nextConsecutive,
      intercalatedAbsences: nextIntercalated,
      dismissalAlertTriggered,
      notes: notes ?? null,
    },
  });

  if (dismissalAlertTriggered) {
    const reasonText = consecutiveAlert
      ? `${nextConsecutive} faltas consecutivas (limite regimental: ${config.committeeAbsenceDismissalConsecutive})`
      : `${nextIntercalated} faltas intercaladas (limite regimental: ${config.committeeAbsenceDismissalIntercalated})`;

    await prisma.pntpAlertNotification.create({
      data: {
        chamberId: ctx.chamberId,
        sourceType: "COMMITTEE_DEADLINE",
        sourceId: membership.id,
        severity: "RED",
        title: `Alerta Art. 46 — Destituição em Comissão (${membership.committee.code})`,
        message: `${membership.councilor.parliamentaryName} atingiu ${reasonText} na ${membership.committee.name}, sujeito(a) à perda de mandato na comissão (RI Art. 46).`,
        channel: "PANEL",
        recipientRole: "PRESIDENT",
        escalatedToInternalControl: true,
      },
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "COMMITTEE_ABSENCE_DISMISSAL_ALERT",
      entityType: "CommitteeMember",
      entityId: membership.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      context: {
        committeeCode: membership.committee.code,
        councilorName: membership.councilor.parliamentaryName,
        reasonText,
      },
    });
  }

  return NextResponse.json({
    member: updated,
    dismissalAlertTriggered,
    consecutiveThreshold: config.committeeAbsenceDismissalConsecutive,
    intercalatedThreshold: config.committeeAbsenceDismissalIntercalated,
  });
}

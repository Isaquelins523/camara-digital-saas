import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  DEFAULT_LEGISLATIVE_PERIODS,
  DEFAULT_TRIBUNE_TIMES,
} from "@/lib/admin/chambers";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

function isValidIpOrCidr(entry: string): boolean {
  const trimmed = entry.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;

  const parts = trimmed.split("/");
  if (parts.length > 2) return false;

  const [ip, prefixStr] = parts;
  if (!ip) return false;

  const ipv4Octets = ip.split(".");
  const isIpv4 =
    ipv4Octets.length === 4 &&
    ipv4Octets.every((o) => /^\d{1,3}$/.test(o) && Number(o) >= 0 && Number(o) <= 255);
  const isIpv6 = ip.includes(":") && /^[0-9a-fA-F:]+$/.test(ip);

  if (!isIpv4 && !isIpv6) return false;

  if (prefixStr !== undefined) {
    if (!/^\d{1,3}$/.test(prefixStr)) return false;
    const prefix = Number(prefixStr);
    if (isIpv4 && (prefix < 0 || prefix > 32)) return false;
    if (isIpv6 && (prefix < 0 || prefix > 128)) return false;
  }

  return true;
}

const updateRegimentSchema = z.object({
  councilorsCount: z.coerce
    .number()
    .int("O número de vereadores deve ser inteiro.")
    .min(5, "O número mínimo de vereadores é 5.")
    .max(55, "O número máximo de vereadores é 55.")
    .optional(),
  maxCommitteesPerCouncilor: z.coerce
    .number()
    .int("O limite de comissões por vereador deve ser inteiro.")
    .min(1, "O mínimo é 1 comissão por vereador.")
    .max(10, "O máximo é 10 comissões por vereador.")
    .optional(),
  presidentCanJoinCommittee: z.boolean().optional(),
  sessionDayOfWeek: z.coerce
    .number()
    .int("O dia da semana deve ser um número entre 0 e 6.")
    .min(0, "Dia da semana inválido (0 = Domingo a 6 = Sábado).")
    .max(6, "Dia da semana inválido (0 = Domingo a 6 = Sábado).")
    .optional(),
  sessionStartTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido. Utilize o formato HH:MM.")
    .optional(),
  sessionMaxDurationMinutes: z.coerce
    .number()
    .int()
    .min(30, "Duração máxima mínima é de 30 minutos.")
    .max(600, "Duração máxima não pode exceder 600 minutos.")
    .optional(),
  minSessionsPerMonth: z.coerce
    .number()
    .int()
    .min(1, "Mínimo de 1 sessão por mês.")
    .max(31, "Máximo de 31 sessões por mês.")
    .optional(),
  pequenoExpedienteMinutes: z.coerce.number().int().min(5).max(240).optional(),
  grandeExpedienteMinutes: z.coerce.number().int().min(5).max(240).optional(),
  ordemDoDiaMinutes: z.coerce.number().int().min(5).max(360).optional(),
  consideracoesFinaisMinutes: z.coerce.number().int().min(5).max(240).optional(),
  protocolAdvanceHours: z.coerce.number().int().min(1).max(720).optional(),
  agendaDeliveryAdvanceHours: z.coerce.number().int().min(1).max(720).optional(),
  committeeDeadlineOrdinaryDays: z.coerce.number().int().min(1).max(180).optional(),
  committeeDeadlineUrgencyDays: z.coerce.number().int().min(1).max(90).optional(),
  committeeDeadlineSpecialDays: z.coerce.number().int().min(1).max(180).optional(),
  committeeViewRequestDays: z.coerce.number().int().min(1).max(30).optional(),
  committeeAvocationHours: z.coerce.number().int().min(1).max(720).optional(),
  lomAmendmentIntersticeDays: z.coerce.number().int().min(1).max(90).optional(),
  autographDeadlineBusinessDays: z.coerce.number().int().min(1).max(60).optional(),
  sanctionVetoDeadlineBusinessDays: z.coerce.number().int().min(1).max(60).optional(),
  vetoJudgmentDeadlineDays: z.coerce.number().int().min(1).max(180).optional(),
  mayorAccountsDeadlineDays: z.coerce.number().int().min(1).max(365).optional(),
  officialGazetteDeadlineDays: z.coerce.number().int().min(1).max(90).optional(),
  duodecimoDueDay: z.coerce
    .number()
    .int()
    .min(1, "Dia de vencimento do duodécimo inválido.")
    .max(31, "Dia de vencimento do duodécimo inválido.")
    .optional(),
  plenaryLatitude: z.coerce
    .number()
    .min(-90, "Latitude inválida.")
    .max(90, "Latitude inválida.")
    .optional(),
  plenaryLongitude: z.coerce
    .number()
    .min(-180, "Longitude inválida.")
    .max(180, "Longitude inválida.")
    .optional(),
  plenaryRadiusMeters: z.coerce
    .number()
    .int("O raio deve ser um número inteiro em metros.")
    .min(10, "Raio mínimo de 10 metros.")
    .max(5000, "Raio máximo de 5000 metros.")
    .optional(),
  plenaryWifiCidrs: z
    .array(
      z
        .string()
        .trim()
        .min(1, "CIDR de rede Wi-Fi não pode ser vazio.")
        .refine(isValidIpOrCidr, "Endereço IP ou CIDR de rede Wi-Fi inválido.")
    )
    .optional(),
  qrRotationSeconds: z.coerce
    .number()
    .int("O tempo de rotação do QR deve ser inteiro em segundos.")
    .min(15, "Rotação mínima do QR é de 15 segundos.")
    .max(300, "Rotação máxima do QR é de 300 segundos.")
    .optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireApiChamberContext("chamber:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = updateRegimentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Parâmetros regimentais inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const updateData: Prisma.ChamberRegimentConfigUpdateInput = {};

    if (data.councilorsCount !== undefined) {
      updateData.councilorsCount = data.councilorsCount;
    }
    if (data.maxCommitteesPerCouncilor !== undefined) {
      updateData.maxCommitteesPerCouncilor = data.maxCommitteesPerCouncilor;
    }
    if (data.presidentCanJoinCommittee !== undefined) {
      updateData.presidentCanJoinCommittee = data.presidentCanJoinCommittee;
    }
    if (data.sessionDayOfWeek !== undefined) {
      updateData.sessionDayOfWeek = data.sessionDayOfWeek;
    }
    if (data.sessionStartTime !== undefined) {
      updateData.sessionStartTime = data.sessionStartTime;
    }
    if (data.sessionMaxDurationMinutes !== undefined) {
      updateData.sessionMaxDurationMinutes = data.sessionMaxDurationMinutes;
    }
    if (data.minSessionsPerMonth !== undefined) {
      updateData.minSessionsPerMonth = data.minSessionsPerMonth;
    }
    if (data.pequenoExpedienteMinutes !== undefined) {
      updateData.pequenoExpedienteMinutes = data.pequenoExpedienteMinutes;
    }
    if (data.grandeExpedienteMinutes !== undefined) {
      updateData.grandeExpedienteMinutes = data.grandeExpedienteMinutes;
    }
    if (data.ordemDoDiaMinutes !== undefined) {
      updateData.ordemDoDiaMinutes = data.ordemDoDiaMinutes;
    }
    if (data.consideracoesFinaisMinutes !== undefined) {
      updateData.consideracoesFinaisMinutes = data.consideracoesFinaisMinutes;
    }
    if (data.protocolAdvanceHours !== undefined) {
      updateData.protocolAdvanceHours = data.protocolAdvanceHours;
    }
    if (data.agendaDeliveryAdvanceHours !== undefined) {
      updateData.agendaDeliveryAdvanceHours = data.agendaDeliveryAdvanceHours;
    }
    if (data.committeeDeadlineOrdinaryDays !== undefined) {
      updateData.committeeDeadlineOrdinaryDays = data.committeeDeadlineOrdinaryDays;
    }
    if (data.committeeDeadlineUrgencyDays !== undefined) {
      updateData.committeeDeadlineUrgencyDays = data.committeeDeadlineUrgencyDays;
    }
    if (data.committeeDeadlineSpecialDays !== undefined) {
      updateData.committeeDeadlineSpecialDays = data.committeeDeadlineSpecialDays;
    }
    if (data.committeeViewRequestDays !== undefined) {
      updateData.committeeViewRequestDays = data.committeeViewRequestDays;
    }
    if (data.committeeAvocationHours !== undefined) {
      updateData.committeeAvocationHours = data.committeeAvocationHours;
    }
    if (data.lomAmendmentIntersticeDays !== undefined) {
      updateData.lomAmendmentIntersticeDays = data.lomAmendmentIntersticeDays;
    }
    if (data.autographDeadlineBusinessDays !== undefined) {
      updateData.autographDeadlineBusinessDays = data.autographDeadlineBusinessDays;
    }
    if (data.sanctionVetoDeadlineBusinessDays !== undefined) {
      updateData.sanctionVetoDeadlineBusinessDays =
        data.sanctionVetoDeadlineBusinessDays;
    }
    if (data.vetoJudgmentDeadlineDays !== undefined) {
      updateData.vetoJudgmentDeadlineDays = data.vetoJudgmentDeadlineDays;
    }
    if (data.mayorAccountsDeadlineDays !== undefined) {
      updateData.mayorAccountsDeadlineDays = data.mayorAccountsDeadlineDays;
    }
    if (data.officialGazetteDeadlineDays !== undefined) {
      updateData.officialGazetteDeadlineDays = data.officialGazetteDeadlineDays;
    }
    if (data.duodecimoDueDay !== undefined) {
      updateData.duodecimoDueDay = data.duodecimoDueDay;
    }
    if (data.plenaryLatitude !== undefined) {
      updateData.plenaryLatitude = data.plenaryLatitude;
    }
    if (data.plenaryLongitude !== undefined) {
      updateData.plenaryLongitude = data.plenaryLongitude;
    }
    if (data.plenaryRadiusMeters !== undefined) {
      updateData.plenaryRadiusMeters = data.plenaryRadiusMeters;
    }
    if (data.plenaryWifiCidrs !== undefined) {
      updateData.plenaryWifiCidrs = data.plenaryWifiCidrs;
    }
    if (data.qrRotationSeconds !== undefined) {
      updateData.qrRotationSeconds = data.qrRotationSeconds;
    }

    const regimentConfig = await prisma.chamberRegimentConfig.upsert({
      where: { chamberId: ctx.chamberId },
      update: updateData,
      create: {
        chamberId: ctx.chamberId,
        legislativePeriodsJson:
          DEFAULT_LEGISLATIVE_PERIODS as unknown as Prisma.InputJsonValue,
        tribuneTimesJson: DEFAULT_TRIBUNE_TIMES as unknown as Prisma.InputJsonValue,
        ...(data.councilorsCount !== undefined
          ? { councilorsCount: data.councilorsCount }
          : {}),
        ...(data.maxCommitteesPerCouncilor !== undefined
          ? { maxCommitteesPerCouncilor: data.maxCommitteesPerCouncilor }
          : {}),
        ...(data.presidentCanJoinCommittee !== undefined
          ? { presidentCanJoinCommittee: data.presidentCanJoinCommittee }
          : {}),
        ...(data.sessionDayOfWeek !== undefined
          ? { sessionDayOfWeek: data.sessionDayOfWeek }
          : {}),
        ...(data.sessionStartTime !== undefined
          ? { sessionStartTime: data.sessionStartTime }
          : {}),
        ...(data.sessionMaxDurationMinutes !== undefined
          ? { sessionMaxDurationMinutes: data.sessionMaxDurationMinutes }
          : {}),
        ...(data.minSessionsPerMonth !== undefined
          ? { minSessionsPerMonth: data.minSessionsPerMonth }
          : {}),
        ...(data.pequenoExpedienteMinutes !== undefined
          ? { pequenoExpedienteMinutes: data.pequenoExpedienteMinutes }
          : {}),
        ...(data.grandeExpedienteMinutes !== undefined
          ? { grandeExpedienteMinutes: data.grandeExpedienteMinutes }
          : {}),
        ...(data.ordemDoDiaMinutes !== undefined
          ? { ordemDoDiaMinutes: data.ordemDoDiaMinutes }
          : {}),
        ...(data.consideracoesFinaisMinutes !== undefined
          ? { consideracoesFinaisMinutes: data.consideracoesFinaisMinutes }
          : {}),
        ...(data.protocolAdvanceHours !== undefined
          ? { protocolAdvanceHours: data.protocolAdvanceHours }
          : {}),
        ...(data.agendaDeliveryAdvanceHours !== undefined
          ? { agendaDeliveryAdvanceHours: data.agendaDeliveryAdvanceHours }
          : {}),
        ...(data.committeeDeadlineOrdinaryDays !== undefined
          ? { committeeDeadlineOrdinaryDays: data.committeeDeadlineOrdinaryDays }
          : {}),
        ...(data.committeeDeadlineUrgencyDays !== undefined
          ? { committeeDeadlineUrgencyDays: data.committeeDeadlineUrgencyDays }
          : {}),
        ...(data.committeeDeadlineSpecialDays !== undefined
          ? { committeeDeadlineSpecialDays: data.committeeDeadlineSpecialDays }
          : {}),
        ...(data.committeeViewRequestDays !== undefined
          ? { committeeViewRequestDays: data.committeeViewRequestDays }
          : {}),
        ...(data.committeeAvocationHours !== undefined
          ? { committeeAvocationHours: data.committeeAvocationHours }
          : {}),
        ...(data.lomAmendmentIntersticeDays !== undefined
          ? { lomAmendmentIntersticeDays: data.lomAmendmentIntersticeDays }
          : {}),
        ...(data.autographDeadlineBusinessDays !== undefined
          ? { autographDeadlineBusinessDays: data.autographDeadlineBusinessDays }
          : {}),
        ...(data.sanctionVetoDeadlineBusinessDays !== undefined
          ? {
              sanctionVetoDeadlineBusinessDays:
                data.sanctionVetoDeadlineBusinessDays,
            }
          : {}),
        ...(data.vetoJudgmentDeadlineDays !== undefined
          ? { vetoJudgmentDeadlineDays: data.vetoJudgmentDeadlineDays }
          : {}),
        ...(data.mayorAccountsDeadlineDays !== undefined
          ? { mayorAccountsDeadlineDays: data.mayorAccountsDeadlineDays }
          : {}),
        ...(data.officialGazetteDeadlineDays !== undefined
          ? { officialGazetteDeadlineDays: data.officialGazetteDeadlineDays }
          : {}),
        ...(data.duodecimoDueDay !== undefined
          ? { duodecimoDueDay: data.duodecimoDueDay }
          : {}),
        ...(data.plenaryLatitude !== undefined
          ? { plenaryLatitude: data.plenaryLatitude }
          : {}),
        ...(data.plenaryLongitude !== undefined
          ? { plenaryLongitude: data.plenaryLongitude }
          : {}),
        ...(data.plenaryRadiusMeters !== undefined
          ? { plenaryRadiusMeters: data.plenaryRadiusMeters }
          : {}),
        ...(data.plenaryWifiCidrs !== undefined
          ? { plenaryWifiCidrs: data.plenaryWifiCidrs }
          : {}),
        ...(data.qrRotationSeconds !== undefined
          ? { qrRotationSeconds: data.qrRotationSeconds }
          : {}),
      },
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "CHAMBER_REGIMENT_UPDATED",
      entityType: "ChamberRegimentConfig",
      entityId: regimentConfig.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        updatedFields: Object.keys(updateData),
      },
    });

    return NextResponse.json({ regimentConfig }, { status: 200 });
  } catch (error) {
    console.error("[api/configuracoes/regiment PATCH] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar parâmetros regimentais da Câmara." },
      { status: 500 }
    );
  }
}

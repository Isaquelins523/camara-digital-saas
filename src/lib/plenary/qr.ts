import crypto from "crypto";
import { prisma, assertChamberId } from "@/lib/prisma";
import { computePlenaryQrBucket, generatePlenaryQrToken } from "@/lib/plenary-realtime";
import { renderQrCodeSvg } from "@/lib/qrcode";

export interface SessionQrResult {
  rotated: boolean;
  qrSecret: string;
  token: string;
  shortCode: string;
  expiresAt: Date;
  svg: string;
}

/**
 * Garante que a sessão com lista de presença aberta tenha `qrSecret` e um token/QR válido
 * para o bucket temporal atual (atualizando o banco caso o bucket tenha expirado).
 */
export async function ensureSessionQrToken(params: {
  chamberId: string;
  session: {
    id: string;
    attendanceOpen: boolean;
    qrSecret: string | null;
    currentQrCode: string | null;
    currentQrExpiresAt: Date | null;
  };
  rotationSeconds: number;
  nowMs?: number;
}): Promise<SessionQrResult | null> {
  const chamberId = assertChamberId(params.chamberId);
  if (!params.session.attendanceOpen) {
    return null;
  }

  const nowMs = params.nowMs ?? Date.now();
  const safeRotation = Math.max(5, Math.floor(params.rotationSeconds));
  const qrSecret = params.session.qrSecret || crypto.randomBytes(24).toString("hex");
  const bucket = computePlenaryQrBucket(nowMs, safeRotation);

  const generated = generatePlenaryQrToken({
    sessionId: params.session.id,
    qrSecret,
    bucket,
    rotationSeconds: safeRotation,
  });

  const needsDbUpdate =
    !params.session.qrSecret ||
    !params.session.currentQrCode ||
    !params.session.currentQrExpiresAt ||
    params.session.currentQrExpiresAt.getTime() <= nowMs ||
    params.session.currentQrCode !== generated.token;

  if (needsDbUpdate) {
    await prisma.legislativeSession.updateMany({
      where: { id: params.session.id, chamberId },
      data: {
        qrSecret,
        currentQrCode: generated.token,
        currentQrExpiresAt: generated.expiresAt,
      },
    });
  }

  const svg = renderQrCodeSvg(generated.token, {
    size: 220,
    margin: 2,
    darkColor: "#0f172a",
    lightColor: "#ffffff",
    title: `QR Code de Presença — Código ${generated.shortCode}`,
  });

  return {
    rotated: needsDbUpdate,
    qrSecret,
    token: generated.token,
    shortCode: generated.shortCode,
    expiresAt: generated.expiresAt,
    svg,
  };
}

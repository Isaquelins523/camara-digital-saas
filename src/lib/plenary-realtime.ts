import crypto from "crypto";
import { assertChamberId } from "./prisma";

export interface PlenaryRealtimeEvent {
  type: string;
  chamberId: string;
  sessionId?: string;
  timestamp: string;
  payload?: Record<string, unknown>;
}

type PlenaryEventListener = (event: PlenaryRealtimeEvent) => void;

interface ChamberBusEntry {
  chamberId: string;
  sessionId?: string;
  listener: PlenaryEventListener;
}

interface PlenaryRealtimeBus {
  subscribersByChamber: Map<string, Set<ChamberBusEntry>>;
}

const globalForPlenaryBus = globalThis as unknown as {
  __plenarioRealtimeBus?: PlenaryRealtimeBus;
};

function getPlenaryBus(): PlenaryRealtimeBus {
  if (!globalForPlenaryBus.__plenarioRealtimeBus) {
    globalForPlenaryBus.__plenarioRealtimeBus = {
      subscribersByChamber: new Map(),
    };
  }
  return globalForPlenaryBus.__plenarioRealtimeBus;
}

/**
 * Inscreve um listener SSE/tempo real estritamente isolado por `chamberId`
 * (e opcionalmente filtrado por `sessionId`).
 */
export function subscribePlenaryEvents(
  chamberIdInput: string,
  listener: PlenaryEventListener,
  sessionId?: string
): () => void {
  const chamberId = assertChamberId(chamberIdInput);
  const bus = getPlenaryBus();
  let set = bus.subscribersByChamber.get(chamberId);
  if (!set) {
    set = new Set();
    bus.subscribersByChamber.set(chamberId, set);
  }

  const entry: ChamberBusEntry = {
    chamberId,
    sessionId,
    listener,
  };
  set.add(entry);

  return () => {
    const currentSet = bus.subscribersByChamber.get(chamberId);
    if (!currentSet) return;
    currentSet.delete(entry);
    if (currentSet.size === 0) {
      bus.subscribersByChamber.delete(chamberId);
    }
  };
}

/**
 * Publica evento em tempo real apenas para assinantes da mesma Câmara (`chamberId`).
 */
export function publishPlenaryEvent(
  event: Omit<PlenaryRealtimeEvent, "timestamp"> & { timestamp?: string }
): void {
  const chamberId = assertChamberId(event.chamberId);
  const bus = getPlenaryBus();
  const subscribers = bus.subscribersByChamber.get(chamberId);
  if (!subscribers || subscribers.size === 0) return;

  const fullEvent: PlenaryRealtimeEvent = {
    ...event,
    chamberId,
    timestamp: event.timestamp ?? new Date().toISOString(),
  };

  for (const sub of subscribers) {
    if (sub.sessionId && fullEvent.sessionId && sub.sessionId !== fullEvent.sessionId) {
      continue;
    }
    try {
      sub.listener(fullEvent);
    } catch {
      // Falha em um assinante individual não interrompe a entrega aos demais
    }
  }
}

/**
 * Calcula o índice determinístico do bucket de rotação de QR Code do Plenário.
 */
export function computePlenaryQrBucket(nowMs: number, rotationSeconds: number): number {
  const safeRotation = Math.max(5, Math.floor(rotationSeconds));
  return Math.floor(nowMs / (safeRotation * 1000));
}

function signPlenaryQrBucket(sessionId: string, qrSecret: string, bucket: number): string {
  return crypto
    .createHmac("sha256", qrSecret)
    .update(`${sessionId}:${bucket}`)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
}

/**
 * Gera token HMAC determinístico por janela de tempo para exibição no Painel TV
 * e leitura no App do Vereador.
 */
export function generatePlenaryQrToken(params: {
  sessionId: string;
  qrSecret: string;
  bucket: number;
  rotationSeconds: number;
}): {
  token: string;
  shortCode: string;
  bucket: number;
  expiresAt: Date;
} {
  const safeRotation = Math.max(5, Math.floor(params.rotationSeconds));
  const shortCode = signPlenaryQrBucket(params.sessionId, params.qrSecret, params.bucket);
  const token = `CAMARA:${params.sessionId}:${params.bucket}:${shortCode}`;
  const expiresAt = new Date((params.bucket + 1) * safeRotation * 1000);

  return {
    token,
    shortCode,
    bucket: params.bucket,
    expiresAt,
  };
}

function matchesBucketToken(params: {
  sessionId: string;
  qrSecret: string;
  bucket: number;
  rawInput: string;
}): boolean {
  const trimmed = params.rawInput.trim();
  if (!trimmed || params.bucket < 0) return false;

  const expectedSig = signPlenaryQrBucket(params.sessionId, params.qrSecret, params.bucket);

  // Aceita token completo (`CAMARA:<sessionId>:<bucket>:<sig>`) ou código curto (`<sig>`)
  let candidateSig = "";
  if (trimmed.startsWith("CAMARA:")) {
    const parts = trimmed.split(":");
    if (parts.length !== 4) return false;
    const [, tokenSessionId, bucketStr, sig] = parts;
    if (tokenSessionId !== params.sessionId) return false;
    if (Number(bucketStr) !== params.bucket) return false;
    candidateSig = sig.toUpperCase();
  } else {
    candidateSig = trimmed.toUpperCase();
  }

  if (candidateSig.length !== expectedSig.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(candidateSig, "utf8"),
    Buffer.from(expectedSig, "utf8")
  );
}

/**
 * Valida token/código QR do Plenário no bucket atual ou no bucket imediatamente anterior (`bucket - 1`)
 * dentro da janela de tolerância de 15 segundos após a virada de rotação.
 */
export function verifyPlenaryQrToken(params: {
  sessionId: string;
  qrSecret: string;
  tokenOrCode: string;
  rotationSeconds: number;
  nowMs?: number;
  graceWindowMs?: number;
}): {
  valid: boolean;
  matchedBucket: number | null;
  usedGraceWindow: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const safeRotation = Math.max(5, Math.floor(params.rotationSeconds));
  const graceWindowMs = params.graceWindowMs ?? 15_000;

  if (!params.qrSecret || !params.tokenOrCode.trim()) {
    return { valid: false, matchedBucket: null, usedGraceWindow: false };
  }

  const currentBucket = computePlenaryQrBucket(nowMs, safeRotation);

  if (
    matchesBucketToken({
      sessionId: params.sessionId,
      qrSecret: params.qrSecret,
      bucket: currentBucket,
      rawInput: params.tokenOrCode,
    })
  ) {
    return { valid: true, matchedBucket: currentBucket, usedGraceWindow: false };
  }

  const bucketStartMs = currentBucket * safeRotation * 1000;
  const elapsedInCurrentBucketMs = nowMs - bucketStartMs;

  if (
    currentBucket > 0 &&
    elapsedInCurrentBucketMs >= 0 &&
    elapsedInCurrentBucketMs <= graceWindowMs &&
    matchesBucketToken({
      sessionId: params.sessionId,
      qrSecret: params.qrSecret,
      bucket: currentBucket - 1,
      rawInput: params.tokenOrCode,
    })
  ) {
    return { valid: true, matchedBucket: currentBucket - 1, usedGraceWindow: true };
  }

  return { valid: false, matchedBucket: null, usedGraceWindow: false };
}

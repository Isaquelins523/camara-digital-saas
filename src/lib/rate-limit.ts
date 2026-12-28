/**
 * Rate limiter em memória leve (sliding window) e controlador de slots SSE por IP.
 * Estado armazenado em `globalThis` para compartilhamento entre rotas no mesmo processo
 * sem vazar timers (`setInterval`) em ambientes de teste.
 */

export interface RateLimitOptions {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  timestamps: number[];
  windowMs: number;
}

interface RateLimiterState {
  buckets: Map<string, RateLimitBucket>;
  sseSlots: Map<string, number>;
  lastCleanupAt: number;
}

const CLEANUP_INTERVAL_MS = 60_000;
const CLEANUP_SIZE_THRESHOLD = 5000;

const globalForRateLimiter = globalThis as unknown as {
  __camaraRateLimiterState?: RateLimiterState;
};

function getRateLimiterState(): RateLimiterState {
  if (!globalForRateLimiter.__camaraRateLimiterState) {
    globalForRateLimiter.__camaraRateLimiterState = {
      buckets: new Map(),
      sseSlots: new Map(),
      lastCleanupAt: 0,
    };
  }
  return globalForRateLimiter.__camaraRateLimiterState;
}

function sweepExpiredBuckets(state: RateLimiterState, now: number): void {
  if (
    now - state.lastCleanupAt < CLEANUP_INTERVAL_MS &&
    state.buckets.size <= CLEANUP_SIZE_THRESHOLD
  ) {
    return;
  }

  for (const [bucketKey, bucket] of state.buckets.entries()) {
    const cutoff = now - bucket.windowMs;
    const active = bucket.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      state.buckets.delete(bucketKey);
    } else if (active.length !== bucket.timestamps.length) {
      bucket.timestamps = active;
    }
  }

  state.lastCleanupAt = now;
}

export function checkRateLimit(options: RateLimitOptions): RateLimitResult {
  const now = options.nowMs ?? Date.now();
  const windowMs = Math.max(1, Math.floor(options.windowMs));
  const limit = Math.floor(options.limit);
  const state = getRateLimiterState();

  sweepExpiredBuckets(state, now);

  if (limit <= 0) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
    };
  }

  const cutoff = now - windowMs;
  const existing = state.buckets.get(options.key);
  const active = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (active.length >= limit) {
    state.buckets.set(options.key, { timestamps: active, windowMs });
    const oldestActive = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + windowMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(now);
  state.buckets.set(options.key, { timestamps: active, windowMs });

  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    retryAfterSeconds: 0,
  };
}

function normalizeIpKey(ip: string): string {
  const trimmed = ip.trim();
  return trimmed || "127.0.0.1";
}

export function acquireSseSlot(ip: string, maxPerIp = 10): boolean {
  if (maxPerIp <= 0) return false;
  const state = getRateLimiterState();
  const cleanIp = normalizeIpKey(ip);
  const current = state.sseSlots.get(cleanIp) ?? 0;

  if (current >= maxPerIp) {
    return false;
  }

  state.sseSlots.set(cleanIp, current + 1);
  return true;
}

export function releaseSseSlot(ip: string): void {
  const state = getRateLimiterState();
  const cleanIp = normalizeIpKey(ip);
  const current = state.sseSlots.get(cleanIp) ?? 0;
  const next = current - 1;

  if (next <= 0) {
    state.sseSlots.delete(cleanIp);
  } else {
    state.sseSlots.set(cleanIp, next);
  }
}

export function resetRateLimiterForTests(): void {
  const state = getRateLimiterState();
  state.buckets.clear();
  state.sseSlots.clear();
  state.lastCleanupAt = 0;
}

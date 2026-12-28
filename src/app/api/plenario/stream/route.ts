import { NextResponse, type NextRequest } from "next/server";
import { extractClientIp, getCurrentChamber } from "@/lib/tenant";
import { subscribePlenaryEvents } from "@/lib/plenary-realtime";
import { buildPublicTvSnapshot } from "@/lib/plenary/snapshot";
import type { PublicTvSnapshot } from "@/lib/plenary/types";
import { acquireSseSlot, releaseSseSlot } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SNAPSHOT_CACHE_TTL_MS = 1500;
const MAX_SSE_CONNECTIONS_PER_IP = 10;

interface CachedSnapshotEntry {
  snapshot: PublicTvSnapshot | null;
  expiresAt: number;
  version: number;
  inFlight?: {
    version: number;
    promise: Promise<PublicTvSnapshot | null>;
  };
}

interface SnapshotCacheState {
  entries: Map<string, CachedSnapshotEntry>;
  versions: Map<string, number>;
}

const globalForStreamCache = globalThis as unknown as {
  __plenarioStreamSnapshotCache?: SnapshotCacheState;
};

function getSnapshotCacheState(): SnapshotCacheState {
  if (!globalForStreamCache.__plenarioStreamSnapshotCache) {
    globalForStreamCache.__plenarioStreamSnapshotCache = {
      entries: new Map(),
      versions: new Map(),
    };
  }
  return globalForStreamCache.__plenarioStreamSnapshotCache;
}

function pruneExpiredSnapshotEntries(state: SnapshotCacheState, now: number): void {
  if (state.entries.size > 200) {
    for (const [key, entry] of state.entries.entries()) {
      if (!entry.inFlight && entry.expiresAt <= now) {
        state.entries.delete(key);
        state.versions.delete(key);
      }
    }
  }
  if (state.versions.size > 200) {
    for (const key of state.versions.keys()) {
      if (!state.entries.has(key)) {
        state.versions.delete(key);
      }
    }
  }
}

async function getSnapshotWithCache(
  chamberId: string,
  sessionId: string | undefined,
  force: boolean
): Promise<PublicTvSnapshot | null> {
  const state = getSnapshotCacheState();
  const cacheKey = `${chamberId}:${sessionId ?? "default"}`;
  const now = Date.now();

  pruneExpiredSnapshotEntries(state, now);

  if (force) {
    const reqVersion = (state.versions.get(cacheKey) ?? 0) + 1;
    state.versions.set(cacheKey, reqVersion);
    state.entries.delete(cacheKey);

    const promise = buildPublicTvSnapshot(chamberId, {
      sessionId,
      rotateQr: true,
    })
      .then((snapshot) => {
        if (state.versions.get(cacheKey) === reqVersion) {
          state.entries.set(cacheKey, {
            snapshot,
            expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS,
            version: reqVersion,
          });
        }
        return snapshot;
      })
      .catch((err) => {
        const current = state.entries.get(cacheKey);
        if (current?.inFlight?.version === reqVersion) {
          state.entries.delete(cacheKey);
        }
        if (!state.entries.has(cacheKey) && state.versions.get(cacheKey) === reqVersion) {
          state.versions.delete(cacheKey);
        }
        throw err;
      });

    state.entries.set(cacheKey, {
      snapshot: null,
      expiresAt: 0,
      version: reqVersion,
      inFlight: { version: reqVersion, promise },
    });

    return promise;
  }

  const existing = state.entries.get(cacheKey);
  if (existing && !existing.inFlight && now < existing.expiresAt) {
    return existing.snapshot;
  }

  if (existing?.inFlight) {
    return existing.inFlight.promise;
  }

  const reqVersion = (state.versions.get(cacheKey) ?? 0) + 1;
  state.versions.set(cacheKey, reqVersion);

  const promise = buildPublicTvSnapshot(chamberId, {
    sessionId,
    rotateQr: true,
  })
    .then((snapshot) => {
      if (state.versions.get(cacheKey) === reqVersion) {
        state.entries.set(cacheKey, {
          snapshot,
          expiresAt: Date.now() + SNAPSHOT_CACHE_TTL_MS,
          version: reqVersion,
        });
      }
      return snapshot;
    })
    .catch((err) => {
      const current = state.entries.get(cacheKey);
      if (current?.inFlight?.version === reqVersion) {
        state.entries.delete(cacheKey);
      }
      if (!state.entries.has(cacheKey) && state.versions.get(cacheKey) === reqVersion) {
        state.versions.delete(cacheKey);
      }
      throw err;
    });

  state.entries.set(cacheKey, {
    snapshot: null,
    expiresAt: 0,
    version: reqVersion,
    inFlight: { version: reqVersion, promise },
  });

  return promise;
}

/**
 * GET /api/plenario/stream
 * Stream SSE em tempo real atrás do Caddy 2 (`X-Accel-Buffering: no`) estritamente isolado por `chamberId`.
 * Somente leitura — retorna snapshots públicos sanitizados.
 */
export async function GET(request: NextRequest) {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json({ error: "Câmara não encontrada" }, { status: 404 });
  }

  const clientIp = extractClientIp(request.headers);
  if (!acquireSseSlot(clientIp, MAX_SSE_CONNECTIONS_PER_IP)) {
    return NextResponse.json(
      { error: "Limite de conexões em tempo real excedido para este endereço." },
      {
        status: 429,
        headers: { "Retry-After": "10" },
      }
    );
  }

  const chamberId = chamber.id;
  const sessionId = request.nextUrl.searchParams.get("sessionId") ?? undefined;
  const encoder = new TextEncoder();

  let closed = false;
  let slotReleased = false;
  let syncTimer: ReturnType<typeof setInterval> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;

  const cleanup = () => {
    if (!slotReleased) {
      slotReleased = true;
      releaseSseSlot(clientIp);
    }
    if (closed) return;
    closed = true;
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    if (streamController) {
      try {
        streamController.close();
      } catch {
        // already closed
      }
    }
  };

  request.signal.addEventListener("abort", cleanup, { once: true });
  if (request.signal.aborted) {
    cleanup();
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      streamController = controller;
      if (closed || request.signal.aborted) {
        cleanup();
        return;
      }

      let lastSignature = "";

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const pushSnapshot = async (force = false) => {
        if (closed) return;
        try {
          const snapshot = await getSnapshotWithCache(chamberId, sessionId, force);
          if (!snapshot || closed) return;

          const signature = JSON.stringify({
            updatedAt: snapshot.session?.updatedAt ?? null,
            qrToken: snapshot.session?.currentQrToken ?? null,
            tvMode: snapshot.session?.tvMode ?? null,
            phase: snapshot.session?.currentPhase ?? null,
            yes: snapshot.activeAgendaItem?.yesCount ?? 0,
            no: snapshot.activeAgendaItem?.noCount ?? 0,
            abs: snapshot.activeAgendaItem?.abstainCount ?? 0,
            imp: snapshot.activeAgendaItem?.impededCount ?? 0,
            votingStatus: snapshot.activeAgendaItem?.votingStatus ?? null,
            result: snapshot.activeAgendaItem?.result ?? null,
            present: snapshot.quorum.presentCount,
            tribuneSpeakerId: snapshot.session?.tribune.speakerId ?? null,
            tribuneRunning: snapshot.session?.tribune.running ?? false,
            tribuneAllocated: snapshot.session?.tribune.allocatedSeconds ?? 0,
            tribuneExtra: snapshot.session?.tribune.extraSeconds ?? 0,
            tribuneOvertime: snapshot.session?.tribune.isOvertime ?? false,
            queueSig: snapshot.speechQueue.map((q) => q.id).join(","),
            historyCount: snapshot.speechHistory.length,
          });

          if (!force && signature === lastSignature) {
            return;
          }
          lastSignature = signature;
          safeEnqueue(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
        } catch {
          // Evita queda do stream por erro transitório
        }
      };

      try {
        await pushSnapshot(true);

        if (closed || request.signal.aborted) {
          cleanup();
          return;
        }

        unsubscribe = subscribePlenaryEvents(
          chamberId,
          () => {
            void pushSnapshot(true);
          },
          sessionId
        );

        // Fallback de sincronização DB + rotação de QR a cada 3 segundos
        syncTimer = setInterval(() => {
          void pushSnapshot(false);
        }, 3000);

        // Keep-alive a cada 15 segundos para evitar timeout de proxy
        pingTimer = setInterval(() => {
          safeEnqueue(": ping\n\n");
        }, 15000);
      } catch {
        cleanup();
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

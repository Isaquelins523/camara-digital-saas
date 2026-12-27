import { NextResponse, type NextRequest } from "next/server";
import { getCurrentChamber } from "@/lib/tenant";
import { subscribePlenaryEvents } from "@/lib/plenary-realtime";
import { buildPublicTvSnapshot } from "@/lib/plenary/snapshot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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

  const chamberId = chamber.id;
  const sessionId = request.nextUrl.searchParams.get("sessionId") ?? undefined;
  const encoder = new TextEncoder();

  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let lastSignature = "";

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
          cleanupFn?.();
        }
      };

      const pushSnapshot = async (force = false) => {
        if (closed) return;
        try {
          const snapshot = await buildPublicTvSnapshot(chamberId, {
            sessionId,
            rotateQr: true,
          });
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

      await pushSnapshot(true);

      const unsubscribe = subscribePlenaryEvents(
        chamberId,
        () => {
          void pushSnapshot(true);
        },
        sessionId
      );

      // Fallback de sincronização DB + rotação de QR a cada 3 segundos
      const syncTimer = setInterval(() => {
        void pushSnapshot(false);
      }, 3000);

      // Keep-alive a cada 15 segundos para evitar timeout de proxy
      const pingTimer = setInterval(() => {
        safeEnqueue(": ping\n\n");
      }, 15000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(syncTimer);
        clearInterval(pingTimer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      cleanupFn = cleanup;
      request.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      cleanupFn?.();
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

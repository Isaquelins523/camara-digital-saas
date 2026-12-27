"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicTvSnapshot } from "@/lib/plenary/types";

export type StreamConnectionState = "connecting" | "connected" | "reconnecting" | "offline";

export function usePlenaryStream(options: {
  sessionId?: string | null;
  onSnapshot?: (snapshot: PublicTvSnapshot) => void;
}) {
  const { sessionId, onSnapshot } = options;
  const [connectionState, setConnectionState] = useState<StreamConnectionState>("connecting");
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;

  useEffect(() => {
    let closed = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 1500;

    const handleOnline = () => {
      if (!closed && (!eventSource || eventSource.readyState === EventSource.CLOSED)) {
        connect();
      }
    };
    const handleOffline = () => {
      if (!closed) {
        setConnectionState("offline");
      }
    };

    const connect = () => {
      if (closed) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setConnectionState("offline");
        return;
      }

      const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
      eventSource = new EventSource(`/api/plenario/stream${query}`);
      setConnectionState((prev) => (prev === "connected" ? "connected" : "connecting"));

      eventSource.onopen = () => {
        if (closed) return;
        retryDelayMs = 1500;
        setConnectionState("connected");
      };

      eventSource.addEventListener("snapshot", (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse((event as MessageEvent).data) as PublicTvSnapshot;
          setConnectionState("connected");
          setLastSyncAt(new Date().toISOString());
          onSnapshotRef.current?.(parsed);
        } catch {
          // ignora payload inválido
        }
      });

      eventSource.onerror = () => {
        if (closed) return;
        eventSource?.close();
        eventSource = null;
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          setConnectionState("offline");
          return;
        }
        setConnectionState("reconnecting");
        reconnectTimer = setTimeout(() => {
          retryDelayMs = Math.min(10000, Math.round(retryDelayMs * 1.5));
          connect();
        }, retryDelayMs);
      };
    };

    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      eventSource?.close();
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      }
    };
  }, [sessionId]);

  return { connectionState, lastSyncAt };
}

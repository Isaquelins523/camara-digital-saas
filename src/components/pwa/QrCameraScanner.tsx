"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => NativeBarcodeDetector;
  }
}

export interface QrCameraScannerProps {
  onScan: (decodedText: string) => void;
  onClose: () => void;
  title?: string;
  helperText?: string;
}

/**
 * Leitor real de QR Code via câmera traseira do celular (Android e iPhone).
 * Usa BarcodeDetector nativo quando disponível e fallback universal com jsQR em canvas.
 */
export function QrCameraScanner({
  onScan,
  onClose,
  title = "Aponte a câmera para o QR Code na TV",
  helperText = "Mantenha o código dentro da moldura verde para leitura automática.",
}: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let lastDecodeAt = 0;

    const stopStream = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
    };

    const startCamera = async () => {
      setStatus("starting");
      setErrorMessage("");

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setStatus("error");
        setErrorMessage(
          "Este navegador não liberou acesso à câmera. Verifique se está acessando via HTTPS."
        );
        return;
      }

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Fallback para qualquer câmera disponível caso o aparelho não aceite constraints de resolução
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false,
          });
        }

        if (!active) {
          stopStream();
          return;
        }

        const video = videoRef.current;
        if (!video) {
          stopStream();
          return;
        }

        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        await video.play();

        if (!active) {
          stopStream();
          return;
        }

        setStatus("scanning");

        let detector: NativeBarcodeDetector | null = null;
        if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
          try {
            detector = new window.BarcodeDetector({ formats: ["qr_code"] });
          } catch {
            detector = null;
          }
        }

        const scanFrame = async (now: number) => {
          if (!active) return;

          const v = videoRef.current;
          const canvas = canvasRef.current;

          if (v && v.readyState >= 2 && v.videoWidth > 0 && now - lastDecodeAt >= 180) {
            lastDecodeAt = now;

            // 1. Tenta BarcodeDetector nativo (Android Chrome ultra-rápido)
            if (detector) {
              try {
                const barcodes = await detector.detect(v);
                const firstVal = barcodes.find((b) => b.rawValue)?.rawValue?.trim();
                if (firstVal && active) {
                  stopStream();
                  onScanRef.current(firstVal);
                  return;
                }
              } catch {
                detector = null;
              }
            }

            // 2. Fallback universal com jsQR em Canvas (iOS Safari + Androids antigos)
            if (canvas && active) {
              const targetWidth = Math.min(v.videoWidth, 640);
              const scale = targetWidth / v.videoWidth;
              const targetHeight = Math.max(1, Math.round(v.videoHeight * scale));

              if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
                canvas.width = targetWidth;
                canvas.height = targetHeight;
              }

              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, targetWidth, targetHeight);
                const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: "dontInvert",
                });
                const text = decoded?.data?.trim();
                if (text && active) {
                  stopStream();
                  onScanRef.current(text);
                  return;
                }
              }
            }
          }

          if (active) {
            rafId = requestAnimationFrame((ts) => {
              void scanFrame(ts);
            });
          }
        };

        rafId = requestAnimationFrame((ts) => {
          void scanFrame(ts);
        });
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Permissão da câmera negada. Libere o acesso à câmera nas configurações do navegador e tente novamente."
            : "Não foi possível abrir a câmera traseira deste aparelho.";
        setStatus("error");
        setErrorMessage(msg);
      }
    };

    void startCamera();

    return () => {
      active = false;
      stopStream();
    };
  }, [retryNonce]);

  return (
    <div className="space-y-3 rounded-xl border-2 border-civic-900 bg-slate-950 p-3 text-white">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
          <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          Fechar
        </button>
      </div>

      {status === "error" ? (
        <div className="space-y-3 rounded-lg border border-rose-500/40 bg-rose-950/60 p-4 text-center">
          <CameraOff className="mx-auto h-7 w-7 text-rose-300" aria-hidden="true" />
          <p className="text-xs text-rose-100">{errorMessage}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Tentar Câmera Novamente
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-lg bg-black aspect-[4/3] w-full">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

          {/* Moldura de mira central */}
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            aria-hidden="true"
          >
            <div className="h-48 w-48 rounded-2xl border-4 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
          </div>

          {status === "starting" && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 text-xs font-semibold text-slate-200">
              Abrindo câmera traseira...
            </div>
          )}
        </div>
      )}

      <p className="text-center text-xs text-slate-300">{helperText}</p>
    </div>
  );
}

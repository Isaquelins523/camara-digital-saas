"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, Smartphone } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const APP_ROUTES = ["/vereador", "/login", "/mesa"];

export function PwaShellController({ chamberName }: { chamberName: string }) {
  const pathname = usePathname();
  const [isStandalone, setIsStandalone] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  const isAppRoute = APP_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // 1. Registra Service Worker globalmente (inclusive em /login e /) para habilitar WebAPK no Android
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
  }, []);

  // 2. Detecta modo PWA instalado (standalone) e captura evento nativo de instalação
  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia("(display-mode: standalone)");
    const checkStandalone = () => {
      const iosStandalone = Boolean(
        (window.navigator as Navigator & { standalone?: boolean }).standalone
      );
      const standalone = mq.matches || iosStandalone;
      setIsStandalone(standalone);
      document.documentElement.dataset.pwaStandalone = standalone ? "true" : "false";
    };

    checkStandalone();
    mq.addEventListener?.("change", checkStandalone);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      document.documentElement.dataset.pwaStandalone = "true";
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      mq.removeEventListener?.("change", checkStandalone);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  // 3. Marca rota de aplicativo para ocultar chrome do Portal Público apenas quando aberto como App instalado
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.pwaAppRoute = isAppRoute ? "true" : "false";
  }, [isAppRoute]);

  const handleInstallClick = async () => {
    if (!deferredPrompt || installing) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } finally {
      setInstalling(false);
    }
  };

  // Barra compacta nativa exibida SOMENTE quando aberto em modo App instalado nas telas de aplicativo
  if (isStandalone && isAppRoute) {
    return (
      <div className="sticky top-0 z-40 flex items-center justify-between bg-civic-950 px-4 py-3 text-white shadow-sm">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/20 text-emerald-300">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold tracking-wide text-emerald-300 uppercase">
              Plenário Digital • App
            </p>
            <p className="truncate text-sm font-semibold text-white">{chamberName}</p>
          </div>
        </div>
      </div>
    );
  }

  // Banner discreto de instalação em 1 toque (apenas em /login e /vereador quando Chrome libera WebAPK)
  if (!isStandalone && isAppRoute && deferredPrompt) {
    return (
      <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2.5">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-emerald-950 sm:text-sm">
            <Smartphone className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="truncate font-medium">
              Instale o <strong>App Plenário</strong> em tela cheia (sem barra do navegador).
            </span>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            disabled={installing}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {installing ? "Instalando..." : "Instalar App"}
          </button>
        </div>
      </div>
    );
  }

  return null;
}

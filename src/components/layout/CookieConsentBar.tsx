"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Cookie, SlidersHorizontal } from "lucide-react";

interface CookiePreferences {
  essential: true;
  accessibility: boolean;
  savedAt: string;
}

const STORAGE_KEY = "camara_cookie_preferences_v1";

/**
 * Faixa discreta de preferências de cookies integrada ao fluxo do rodapé (NUNCA fixa/flutuante
 * sobrepondo conteúdo, em conformidade com WCAG 2.1 AA e PNTP Dim. 13/15).
 */
export function CookieConsentBar() {
  const [hydrated, setHydrated] = useState(false);
  const [savedPrefs, setSavedPrefs] = useState<CookiePreferences | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [accessibilityOpt, setAccessibilityOpt] = useState(true);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CookiePreferences>;
        if (parsed && typeof parsed.savedAt === "string") {
          const prefs: CookiePreferences = {
            essential: true,
            accessibility: parsed.accessibility !== false,
            savedAt: parsed.savedAt,
          };
          setSavedPrefs(prefs);
          setAccessibilityOpt(prefs.accessibility);
        }
      }
    } catch {
      // ignora erro de localStorage bloqueado
    } finally {
      setHydrated(true);
    }
  }, []);

  function savePreferences(accessibility: boolean) {
    const prefs: CookiePreferences = {
      essential: true,
      accessibility,
      savedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignora erro de localStorage
    }
    setSavedPrefs(prefs);
    setAccessibilityOpt(accessibility);
    setExpanded(false);
  }

  if (!hydrated) {
    return null;
  }

  // Após salvo e fechado, exibe apenas um controle discreto no rodapé para reabrir
  if (savedPrefs && !expanded) {
    return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
          Preferências de cookies salvas ({savedPrefs.accessibility ? "Essenciais + Acessibilidade" : "Apenas essenciais"}).
        </span>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/15"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Alterar preferências de cookies
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Preferências de cookies e privacidade"
      className="mt-8 rounded-2xl border border-white/15 bg-white/[0.06] p-4 text-xs text-slate-200 sm:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-bold text-white">Privacidade e Preferências de Cookies (LGPD)</p>
            <p className="leading-relaxed text-slate-300">
              Utilizamos apenas cookies essenciais de segurança e armazenamento local opcional para
              lembrar suas escolhas de acessibilidade (fonte e alto contraste). Sem rastreamento
              publicitário. Consulte a{" "}
              <Link
                href="/politica-de-cookies"
                className="font-semibold text-sky-200 underline hover:text-white"
              >
                Política de Cookies
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {expanded ? "Ocultar opções" : "Personalizar"}
          </button>
          <button
            type="button"
            onClick={() => savePreferences(false)}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
          >
            Apenas essenciais
          </button>
          <button
            type="button"
            onClick={() => savePreferences(true)}
            className="inline-flex min-h-[40px] items-center rounded-xl bg-legislative-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-legislative-600"
          >
            Aceitar e salvar
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="font-bold text-white">Essenciais (sempre ativos)</p>
            <p className="mt-1 text-slate-300">
              Garantem a segurança do portal e o funcionamento de sessões autenticadas internas.
            </p>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <input
              type="checkbox"
              checked={accessibilityOpt}
              onChange={(e) => setAccessibilityOpt(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-white/30"
            />
            <span>
              <strong className="block text-white">Preferências de Acessibilidade</strong>
              <span className="mt-0.5 block text-slate-300">
                Lembra o ajuste de tamanho da fonte e o modo Alto Contraste entre visitas.
              </span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
}

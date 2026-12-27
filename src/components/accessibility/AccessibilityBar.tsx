"use client";

import React from "react";
import Link from "next/link";
import { Contrast, Hand, Map } from "lucide-react";
import { useAccessibility } from "./AccessibilityProvider";

/**
 * Barra de Acessibilidade WCAG 2.1 AA (PNTP Dim. 13):
 * - Atalho pular para o conteúdo principal
 * - A- / A / A+
 * - Alto Contraste
 * - Mapa do Site
 * - Gatilho único e limpo de VLibras (ZERO widgets flutuantes cobrindo conteúdo)
 */
export function AccessibilityBar() {
  const { fontScale, highContrast, decreaseFont, resetFont, increaseFont, toggleHighContrast } =
    useAccessibility();

  return (
    <div
      className="border-b border-white/10 bg-civic-950 text-[11px] text-slate-200 sm:text-xs"
      role="region"
      aria-label="Barra de acessibilidade"
    >
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>

      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <a
            href="#conteudo-principal"
            className="rounded-md px-1.5 py-0.5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            [1] Conteúdo
          </a>
          <a
            href="#navegacao-principal"
            className="rounded-md px-1.5 py-0.5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            [2] Menu
          </a>
          <Link
            href="/mapa-do-site"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Map className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            Mapa do Site
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="sr-only">Ajuste de tamanho de fonte ({fontScale}%)</span>
          <div className="inline-flex items-center overflow-hidden rounded-md border border-white/15 bg-white/5">
            <button
              type="button"
              onClick={decreaseFont}
              aria-label="Diminuir tamanho da fonte"
              className="px-2 py-0.5 font-semibold text-white transition-colors hover:bg-white/15"
            >
              A-
            </button>
            <button
              type="button"
              onClick={resetFont}
              aria-label="Restaurar tamanho padrão da fonte"
              className="border-x border-white/15 px-2 py-0.5 font-semibold text-white transition-colors hover:bg-white/15"
            >
              A
            </button>
            <button
              type="button"
              onClick={increaseFont}
              aria-label="Aumentar tamanho da fonte"
              className="px-2 py-0.5 font-semibold text-white transition-colors hover:bg-white/15"
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={toggleHighContrast}
            aria-pressed={highContrast}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-0.5 font-medium text-white transition-colors hover:bg-white/15"
          >
            <Contrast className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            {highContrast ? "Contraste Padrão" : "Alto Contraste"}
          </button>

          <a
            href="https://www.gov.br/governodigital/pt-br/acessibilidade-e-usuario/vlibras"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-0.5 font-medium text-white transition-colors hover:bg-white/15"
            title="Acessibilidade em Libras (VLibras)"
          >
            <Hand className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            VLibras
          </a>
        </div>
      </div>
    </div>
  );
}

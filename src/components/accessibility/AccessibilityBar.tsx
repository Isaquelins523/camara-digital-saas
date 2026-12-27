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
      className="border-b border-civic-800 bg-civic-950 text-xs text-slate-100"
      role="region"
      aria-label="Barra de acessibilidade"
    >
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>

      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="#conteudo-principal"
            className="rounded px-1.5 py-0.5 hover:bg-civic-800 hover:underline"
          >
            [1] Conteúdo
          </a>
          <a
            href="#navegacao-principal"
            className="rounded px-1.5 py-0.5 hover:bg-civic-800 hover:underline"
          >
            [2] Menu
          </a>
          <Link
            href="/mapa-do-site"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-civic-800 hover:underline"
          >
            <Map className="h-3.5 w-3.5" aria-hidden="true" />
            Mapa do Site
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="sr-only">Ajuste de tamanho de fonte ({fontScale}%)</span>
          <button
            type="button"
            onClick={decreaseFont}
            aria-label="Diminuir tamanho da fonte"
            className="rounded border border-civic-700 px-2 py-0.5 font-semibold hover:bg-civic-800"
          >
            A-
          </button>
          <button
            type="button"
            onClick={resetFont}
            aria-label="Restaurar tamanho padrão da fonte"
            className="rounded border border-civic-700 px-2 py-0.5 font-semibold hover:bg-civic-800"
          >
            A
          </button>
          <button
            type="button"
            onClick={increaseFont}
            aria-label="Aumentar tamanho da fonte"
            className="rounded border border-civic-700 px-2 py-0.5 font-semibold hover:bg-civic-800"
          >
            A+
          </button>

          <button
            type="button"
            onClick={toggleHighContrast}
            aria-pressed={highContrast}
            className="ml-1 inline-flex items-center gap-1 rounded border border-civic-700 px-2.5 py-0.5 font-medium hover:bg-civic-800"
          >
            <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
            {highContrast ? "Contraste Padrão" : "Alto Contraste"}
          </button>

          <a
            href="https://www.gov.br/governodigital/pt-br/acessibilidade-e-usuario/vlibras"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border border-civic-700 px-2.5 py-0.5 font-medium hover:bg-civic-800"
            title="Acessibilidade em Libras (VLibras)"
          >
            <Hand className="h-3.5 w-3.5" aria-hidden="true" />
            VLibras
          </a>
        </div>
      </div>
    </div>
  );
}

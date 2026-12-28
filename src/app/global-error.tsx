"use client";

import React, { useEffect, useRef } from "react";
import "./globals.css";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const reportedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${error.digest ?? ""}:${error.message ?? ""}:${error.stack ?? ""}`;
    if (reportedKeyRef.current === key) return;
    reportedKeyRef.current = key;

    const payload = {
      message: error.message?.trim() || "Erro inesperado na interface",
      stack: error.stack ?? null,
      pathname: typeof window !== "undefined" ? window.location.pathname || "/" : "/",
      digest: error.digest ?? null,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
    };

    void fetch("/api/observability/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="pt-BR">
      <body className="flex min-h-screen items-center justify-center bg-surface px-4 py-12 font-sans text-ink antialiased sm:px-6">
        <main className="w-full max-w-2xl min-w-0">
          <section
            role="alert"
            aria-labelledby="global-error-title"
            className="w-full min-w-0 rounded-2xl border border-line bg-surface-elevated p-6 shadow-card sm:p-8"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-700 ring-1 ring-red-200/80">
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Erro crítico de aplicação
                </p>
                <h1
                  id="global-error-title"
                  className="text-xl font-extrabold tracking-tight text-civic-950 sm:text-2xl"
                >
                  Ocorreu um erro inesperado no sistema
                </h1>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Não foi possível concluir a renderização desta página. Você pode
                  tentar novamente ou retornar à página inicial da plataforma.
                </p>
              </div>
            </div>

            {error.digest && (
              <div className="mt-5 rounded-xl border border-line bg-surface-muted/60 px-4 py-3">
                <p className="text-xs font-semibold text-ink-muted">
                  Código de referência para suporte:
                </p>
                <code className="mt-1 block break-all font-mono text-xs font-bold text-ink">
                  {error.digest}
                </code>
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-civic-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-all hover:bg-civic-800 active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Tentar Novamente
              </button>

              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line bg-surface-elevated px-5 py-2.5 text-sm font-bold text-ink shadow-sm transition-colors hover:bg-surface-muted"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                Voltar ao Início
              </a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}

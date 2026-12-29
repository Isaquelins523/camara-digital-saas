"use client";

import React, { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";

export function ShareNewsButtons({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      const url = typeof window !== "undefined" ? window.location.href : "";
      if (!url) return;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  function handleWhatsApp() {
    if (typeof window === "undefined") return;
    const text = `${title} — ${window.location.href}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-civic-900 transition-colors hover:bg-surface-muted"
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Link copiado
          </>
        ) : (
          <>
            <Copy className="h-4 w-4 text-civic-700" aria-hidden="true" />
            Copiar link
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleWhatsApp}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-legislative-800 transition-colors hover:bg-emerald-100"
      >
        <Share2 className="h-4 w-4" aria-hidden="true" />
        Compartilhar no WhatsApp
      </button>
    </div>
  );
}

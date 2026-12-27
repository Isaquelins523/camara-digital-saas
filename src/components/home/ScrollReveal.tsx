"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type RevealVariant = "fade-up" | "fade-left" | "fade-right" | "scale-in";

interface ScrollRevealProps {
  children: React.ReactNode;
  variant?: RevealVariant;
  delayMs?: number;
  className?: string;
}

const VARIANT_HIDDEN_CLASS: Record<RevealVariant, string> = {
  "fade-up": "reveal-fade-up",
  "fade-left": "reveal-fade-left",
  "fade-right": "reveal-fade-right",
  "scale-in": "reveal-scale-in",
};

/**
 * Motor leve de Scroll Reveal usando IntersectionObserver (sem libs externas).
 * - Renderiza visível em SSR/sem JS e aplica entrada suave quando entra na viewport.
 * - Respeita prefers-reduced-motion e garante que nenhum bloco fique preso em opacity: 0.
 */
export function ScrollReveal({
  children,
  variant = "fade-up",
  delayMs = 0,
  className,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"ssr" | "hidden" | "visible">("ssr");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || typeof IntersectionObserver === "undefined") {
      setState("visible");
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.94 && rect.bottom > 0) {
      setState("visible");
      return;
    }

    setState("hidden");

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            setState("visible");
            observer.unobserve(el);
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -20px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const revealClass =
    state === "hidden"
      ? cn("reveal-hidden", VARIANT_HIDDEN_CLASS[variant])
      : state === "visible"
        ? "reveal-visible"
        : "";

  return (
    <div
      ref={ref}
      style={delayMs > 0 && state !== "ssr" ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={cn(revealClass, className)}
    >
      {children}
    </div>
  );
}

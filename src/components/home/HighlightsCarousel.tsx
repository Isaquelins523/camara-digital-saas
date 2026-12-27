"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  MessageSquare,
  Package,
  ShieldCheck,
  Tv,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";

interface HighlightsCarouselProps {
  pntpScorePercent: number;
  sessionScheduleLabel: string;
  propositionsCount: number;
  committeesCount: number;
  publishedMinutesCount: number;
  assetsCount: number;
  vehiclesCount: number;
  contractsCount: number;
}

export function HighlightsCarousel({
  pntpScorePercent,
  sessionScheduleLabel,
  propositionsCount,
  committeesCount,
  publishedMinutesCount,
  assetsCount,
  vehiclesCount,
  contractsCount,
}: HighlightsCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const slides = [
    {
      id: "transparencia",
      badge: `PNTP ${pntpScorePercent.toFixed(0)}% • Selo Diamante`,
      title: "Transparência em Tempo Real",
      description:
        "Receitas de duodécimos, despesas, licitações, folha de pagamento e contratos em dados abertos (CSV, XLSX, JSON e PDF).",
      metric: `${contractsCount} contratos monitorados • Série 2023–2026`,
      href: "/transparencia",
      cta: "Abrir Portal da Transparência",
      icon: ShieldCheck,
      gradient: "from-emerald-50 via-white to-sky-50/70",
      iconBg: "bg-emerald-100 text-emerald-800 ring-emerald-200/80",
      accentBar: "from-emerald-600 to-sky-600",
    },
    {
      id: "plenario",
      badge: "Tempo Real",
      title: "Plenário Digital ao Vivo",
      description:
        "Acompanhe a abertura da sessão, quórum em plenário, cronômetro da tribuna e placar nominal de cada votação ao vivo.",
      metric: `Sessões ordinárias: ${sessionScheduleLabel}`,
      href: "/painel-tv",
      cta: "Assistir Painel ao Vivo",
      icon: Tv,
      gradient: "from-civic-50 via-white to-sky-50/70",
      iconBg: "bg-civic-100 text-civic-900 ring-civic-200/80",
      accentBar: "from-civic-800 to-sky-600",
    },
    {
      id: "projetos",
      badge: "Dimensão 20.3 & 20.5",
      title: "Projetos de Lei e Comissões",
      description:
        "Consulte a tramitação completa das matérias legislativas, relatórios, votos individuais nas comissões e textos integrais.",
      metric: `${propositionsCount} matérias • ${committeesCount} Comissões Permanentes`,
      href: "/transparencia/projetos",
      cta: "Consultar Projetos de Lei",
      icon: FileText,
      gradient: "from-amber-50/80 via-white to-orange-50/50",
      iconBg: "bg-amber-100 text-amber-800 ring-amber-200/80",
      accentBar: "from-amber-600 to-civic-800",
    },
    {
      id: "atas",
      badge: "Dimensão 20.6 & 20.7",
      title: "Atas e Presença dos Vereadores",
      description:
        "Atas oficiais publicadas automaticamente após cada sessão, acompanhadas da lista nominal de presença e votações.",
      metric: `${publishedMinutesCount} ata(s) oficial(is) publicada(s)`,
      href: "/transparencia/atas",
      cta: "Ler Atas e Presenças",
      icon: ClipboardList,
      gradient: "from-sky-50 via-white to-civic-50/60",
      iconBg: "bg-sky-100 text-sky-800 ring-sky-200/80",
      accentBar: "from-sky-600 to-civic-900",
    },
    {
      id: "esic-ouvidoria",
      badge: "Controle Social • LAI",
      title: "e-SIC e Ouvidoria Legislativa",
      description:
        "Canais separados para solicitar informações públicas com prazo legal ou enviar sugestões, elogios e denúncias sigilosas.",
      metric: "Protocolos digitais com acompanhamento online",
      href: "/transparencia/esic",
      secondaryHref: "/transparencia/ouvidoria",
      secondaryLabel: "Ouvidoria",
      cta: "Abrir e-SIC",
      icon: MessageSquare,
      gradient: "from-emerald-50/70 via-white to-civic-50/50",
      iconBg: "bg-emerald-100 text-emerald-800 ring-emerald-200/80",
      accentBar: "from-emerald-600 to-civic-800",
    },
    {
      id: "patrimonio",
      badge: "Gestão Pública Aberta",
      title: "Patrimônio Público e Frota Oficial",
      description:
        "Inventário de bens permanentes identificados por QR Code, estado de conservação e prestação de contas da frota oficial.",
      metric: `${assetsCount} bens públicos • ${vehiclesCount} veículos oficiais`,
      href: "/transparencia/patrimonio",
      secondaryHref: "/transparencia/frota",
      secondaryLabel: "Frota",
      cta: "Ver Patrimônio",
      icon: Package,
      gradient: "from-slate-50 via-white to-amber-50/60",
      iconBg: "bg-amber-100 text-amber-800 ring-amber-200/80",
      accentBar: "from-amber-600 to-emerald-600",
    },
  ];

  const scrollToSlide = useCallback((index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const bounded = (index + slides.length) % slides.length;
    const child = track.children[bounded] as HTMLElement | undefined;
    if (child) {
      track.scrollTo({
        left: child.offsetLeft - track.offsetLeft,
        behavior: "smooth",
      });
    }
    setActiveIndex(bounded);
  }, [slides.length]);

  // Sincroniza indicador ativo ao rolar por toque (swipe)
  const handleScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const children = Array.from(track.children) as HTMLElement[];
    if (children.length === 0) return;
    const scrollLeft = track.scrollLeft;
    let closest = 0;
    let minDiff = Infinity;
    children.forEach((el, idx) => {
      const diff = Math.abs(el.offsetLeft - track.offsetLeft - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closest = idx;
      }
    });
    setActiveIndex(closest);
  }, []);

  // Autoplay suave com pausa automática no hover/focus e respeito a prefers-reduced-motion
  useEffect(() => {
    if (paused) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const timer = setInterval(() => {
      scrollToSlide(activeIndex + 1);
    }, 5500);
    return () => clearInterval(timer);
  }, [activeIndex, paused, scrollToSlide]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollToSlide(activeIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollToSlide(activeIndex - 1);
    }
  };

  return (
    <section
      aria-labelledby="sec-destaques"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={handleKeyDown}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="green" dot>
            Acesso Direto sem Login
          </Badge>
          <h2
            id="sec-destaques"
            className="mt-2 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl"
          >
            Destaques &amp; Serviços ao Cidadão
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Navegue pelos principais serviços digitais da Câmara Municipal em tempo real.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollToSlide(activeIndex - 1)}
            aria-label="Slide anterior de destaques"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-civic-950 shadow-sm transition-all hover:border-civic-300 hover:bg-civic-50 active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToSlide(activeIndex + 1)}
            aria-label="Próximo slide de destaques"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-civic-950 shadow-sm transition-all hover:border-civic-300 hover:bg-civic-50 active:scale-95"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Trilha Horizontal Scroll-Snap */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2"
      >
        {slides.map((slide, idx) => {
          const Icon = slide.icon;
          const isActive = idx === activeIndex;
          return (
            <article
              key={slide.id}
              className={`group relative flex w-[88%] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-5 shadow-card transition-all duration-300 sm:w-[48%] lg:w-[32%] ${slide.gradient} ${
                isActive ? "border-civic-300 shadow-elevated" : "border-line hover:border-civic-200"
              }`}
            >
              {/* Barra superior de progresso/destaque do slide */}
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r transition-opacity duration-300 ${slide.accentBar} ${
                  isActive ? "opacity-100" : "opacity-35 group-hover:opacity-80"
                }`}
              />

              <div>
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl ring-1 ${slide.iconBg}`}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <span className="rounded-full border border-line/80 bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-civic-900">
                    {slide.badge}
                  </span>
                </div>

                <h3 className="mt-4 text-lg font-extrabold tracking-tight text-civic-950">
                  {slide.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{slide.description}</p>
                <p className="mt-3 text-xs font-semibold text-civic-800 tabular-nums">
                  {slide.metric}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 pt-3 border-t border-line/60">
                <Link
                  href={slide.href}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-civic-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-civic-800 active:scale-[0.98]"
                >
                  {slide.cta}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                {slide.secondaryHref && slide.secondaryLabel && (
                  <Link
                    href={slide.secondaryHref}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-civic-900 transition-colors hover:bg-civic-50"
                  >
                    {slide.secondaryLabel}
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Indicadores (Dots) + Status de Progresso */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Slides de destaques">
          {slides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              aria-label={`Ir para destaque ${idx + 1}: ${slide.title}`}
              onClick={() => scrollToSlide(idx)}
              className="flex min-h-[32px] items-center px-1"
            >
              <span
                className={`block h-2 rounded-full transition-all duration-300 ${
                  idx === activeIndex
                    ? "w-7 bg-civic-900"
                    : "w-2 bg-slate-300 hover:bg-slate-400"
                }`}
              />
            </button>
          ))}
        </div>

        <Link
          href="/transparencia"
          className="inline-flex items-center gap-1 text-xs font-bold text-civic-800 hover:underline"
        >
          Ver todas as 26 consultas
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

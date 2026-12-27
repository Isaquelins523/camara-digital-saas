"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  FileText,
  Package,
  Search,
  ShieldCheck,
  Tv,
  Users,
} from "lucide-react";
import { AnimatedCounter } from "./AnimatedCounter";

export interface HomeHeroProps {
  chamberName: string;
  municipality: string;
  state: string;
  councilorsCount: number;
  propositionsCount: number;
  assetsCount: number;
  vehiclesCount: number;
  pntpScorePercent: number;
  essentialsCompliant: number;
  essentialsTotal: number;
}

const QUICK_SEARCH_CHIPS = [
  { label: "Despesas", q: "despesa" },
  { label: "Licitações", q: "licitacao" },
  { label: "Vereadores", q: "vereadores" },
  { label: "Atas", q: "ata" },
  { label: "Projetos de Lei", q: "projeto" },
];

export function HomeHero({
  chamberName,
  municipality,
  state,
  councilorsCount,
  propositionsCount,
  assetsCount,
  vehiclesCount,
  pntpScorePercent,
  essentialsCompliant,
  essentialsTotal,
}: HomeHeroProps) {
  return (
    <section className="bg-civic-hero relative overflow-hidden border-b border-civic-800/60 text-white">
      {/* Orbes de luz ambiental suaves (ocultos automaticamente em Alto Contraste e reduced-motion) */}
      <div
        aria-hidden="true"
        className="ambient-orb animate-ambient-float pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="ambient-orb animate-ambient-float-slow pointer-events-none absolute -bottom-28 right-[-60px] h-96 w-96 rounded-full bg-sky-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="bg-civic-grid pointer-events-none absolute inset-0 opacity-70"
      />

      <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-16">
        <div className="space-y-6 lg:col-span-7">
          {/* Selo vivo no topo */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-3.5 py-1 text-xs font-semibold text-sky-100 shadow-sm backdrop-blur-sm">
              <Award className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              Portal Oficial • Meta PNTP 2026 — Selo Diamante
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-100 backdrop-blur-sm tabular-nums">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              {essentialsCompliant}/{essentialsTotal} Critérios Essenciais Ativos
            </span>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-sky-200/90">
              Poder Legislativo Municipal • {municipality}
              {state ? ` — ${state}` : ""}
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.1]">
              {chamberName}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-slate-200/95 sm:text-lg">
              Acompanhe as sessões plenárias ao vivo, consulte projetos de lei, votações nominais,
              contratos e despesas públicas em dados abertos e atualizados em tempo real.
            </p>
          </div>

          {/* Busca Global Integrada + Chips de Busca Rápida */}
          <div className="max-w-2xl space-y-3">
            <form
              action="/transparencia/busca"
              method="GET"
              role="search"
              aria-label="Pesquisar no Portal da Transparência e Legislativo"
            >
              <label htmlFor="hero-global-search" className="sr-only">
                Pesquisar leis, despesas, vereadores ou licitações
              </label>
              <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-white/10 p-2 shadow-elevated backdrop-blur-md sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="hero-global-search"
                    type="search"
                    name="q"
                    placeholder="Buscar leis, despesas, vereadores, contratos ou atas..."
                    className="min-h-[46px] w-full rounded-xl border border-white/15 bg-white/95 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-500 transition-all focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-legislative-600 px-5 py-2.5 text-sm font-bold text-white shadow-glow-emerald transition-all hover:bg-legislative-500 active:scale-[0.98]"
                >
                  Pesquisar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 font-semibold text-slate-300">Buscas rápidas:</span>
              {QUICK_SEARCH_CHIPS.map((chip) => (
                <Link
                  key={chip.label}
                  href={`/transparencia/busca?q=${encodeURIComponent(chip.q)}`}
                  className="rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 font-medium text-slate-100 backdrop-blur-sm transition-all hover:border-sky-300/50 hover:bg-white/15 hover:text-white"
                >
                  {chip.label}
                </Link>
              ))}
            </div>
          </div>

          {/* CTA Duplo Hierarquizado */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/transparencia"
              className="cta-shimmer-effect inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-civic-950 shadow-elevated transition-all hover:-translate-y-0.5 hover:bg-slate-50 active:scale-[0.98]"
            >
              <ShieldCheck className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Acessar Portal da Transparência
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <Link
              href="/painel-tv"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:bg-white/20 active:scale-[0.98]"
            >
              <Tv className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              Acompanhar Plenário ao Vivo
            </Link>

            <Link
              href="/login"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              Acesso Interno
            </Link>
          </div>
        </div>

        {/* Painel Lateral de KPIs Glassmorphism com Contadores Animados */}
        <div className="grid grid-cols-2 gap-3.5 lg:col-span-5">
          <div className="group rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-sky-300/40 hover:bg-white/[0.12]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/25">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
              <AnimatedCounter value={councilorsCount} />
            </p>
            <p className="mt-1 text-xs font-medium text-slate-200">Vereadores em Exercício</p>
          </div>

          <div className="group rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-emerald-300/40 hover:bg-white/[0.12]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/25">
              <Award className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
              <AnimatedCounter value={Math.round(pntpScorePercent)} suffix="%" />
            </p>
            <p className="mt-1 text-xs font-medium text-slate-200">Índice PNTP Selo Diamante</p>
          </div>

          <div className="group rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-amber-300/40 hover:bg-white/[0.12]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/25">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
              <AnimatedCounter value={propositionsCount} />
            </p>
            <p className="mt-1 text-xs font-medium text-slate-200">Matérias Legislativas</p>
          </div>

          <div className="group rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-sky-300/40 hover:bg-white/[0.12]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/25">
              <Package className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
              <AnimatedCounter value={assetsCount} />{" "}
              <span className="text-lg font-semibold text-slate-300">
                / <AnimatedCounter value={vehiclesCount} />
              </span>
            </p>
            <p className="mt-1 text-xs font-medium text-slate-200">Bens / Veículos Oficiais</p>
          </div>
        </div>
      </div>
    </section>
  );
}

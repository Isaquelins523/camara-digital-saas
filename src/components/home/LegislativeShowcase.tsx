"use client";

import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Gavel,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";

export interface ShowcaseProposition {
  id: string;
  protocolNumber: string;
  type: string;
  number: number;
  year: number;
  summary: string;
  status: string;
  protocolledAt: string;
}

export interface ShowcaseCommittee {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isMandatoryFirst: boolean;
  membersCount: number;
}

type ShowcaseTab = "todas" | "materias" | "comissoes";

export function LegislativeShowcase({
  chamberName,
  propositions,
  committees,
}: {
  chamberName: string;
  propositions: ShowcaseProposition[];
  committees: ShowcaseCommittee[];
}) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>("todas");
  const propTrackRef = useRef<HTMLDivElement>(null);
  const [propIndex, setPropIndex] = useState(0);

  const scrollPropTo = useCallback(
    (index: number) => {
      const track = propTrackRef.current;
      if (!track || propositions.length === 0) return;
      const bounded = (index + propositions.length) % propositions.length;
      const child = track.children[bounded] as HTMLElement | undefined;
      if (child) {
        track.scrollTo({
          left: child.offsetLeft - track.offsetLeft,
          behavior: "smooth",
        });
      }
      setPropIndex(bounded);
    },
    [propositions.length]
  );

  const handlePropScroll = useCallback(() => {
    const track = propTrackRef.current;
    if (!track) return;
    const children = Array.from(track.children) as HTMLElement[];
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
    setPropIndex(closest);
  }, []);

  const showPropositions = activeTab === "todas" || activeTab === "materias";
  const showCommittees = activeTab === "todas" || activeTab === "comissoes";

  return (
    <section aria-labelledby="sec-vitrine-legislativa" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="navy" dot>
            Dimensão 20.3 &amp; 20.5 • Atividade Legislativa
          </Badge>
          <h2
            id="sec-vitrine-legislativa"
            className="mt-2 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl"
          >
            Tramitação Recente &amp; Comissões Permanentes
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Filtre entre as matérias protocoladas na {chamberName} e os colegiados técnicos
            permanentes.
          </p>
        </div>

        {/* Filtro Rápido por Abas Interativas (sem recarregar a página) */}
        <div
          role="tablist"
          aria-label="Filtrar vitrine legislativa"
          className="inline-flex rounded-2xl border border-line bg-surface-elevated p-1 shadow-card"
        >
          {(
            [
              { id: "todas", label: "Visão Integrada" },
              { id: "materias", label: `Matérias (${propositions.length})` },
              { id: "comissoes", label: `Comissões (${committees.length})` },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                  selected
                    ? "bg-civic-900 text-white shadow-sm"
                    : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Carrossel de Matérias Recentes em Tramitação */}
      {showPropositions && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-civic-950 sm:text-lg">
              <ClipboardList className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Matérias Recentes em Tramitação
            </h3>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollPropTo(propIndex - 1)}
                aria-label="Matéria anterior"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-civic-950 shadow-sm transition-all hover:border-civic-300 hover:bg-civic-50"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollPropTo(propIndex + 1)}
                aria-label="Próxima matéria"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-civic-950 shadow-sm transition-all hover:border-civic-300 hover:bg-civic-50"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <Link
                href="/transparencia/projetos"
                className="hidden min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface-elevated px-3.5 text-xs font-bold text-civic-900 hover:bg-civic-50 sm:inline-flex"
              >
                Ver todas
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div
            ref={propTrackRef}
            onScroll={handlePropScroll}
            aria-roledescription="carousel"
            className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2"
          >
            {propositions.map((p) => {
              const isApproved =
                p.status === "SANCTIONED" ||
                p.status === "PROMULGATED" ||
                p.status === "APPROVED";
              return (
                <article
                  key={p.id}
                  className="group relative flex w-[88%] shrink-0 snap-start flex-col justify-between rounded-2xl border border-line bg-surface-elevated p-5 pl-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-civic-300 hover:shadow-elevated sm:w-[48%] lg:w-[32%]"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-4 left-0 top-4 w-1.5 rounded-r-full ${
                      isApproved ? "bg-emerald-600" : "bg-civic-700"
                    }`}
                  />

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="navy">
                        {labelPtBr(p.type)} nº {String(p.number).padStart(3, "0")}/{p.year}
                      </Badge>
                      <Badge variant={isApproved ? "green" : "yellow"} dot>
                        {labelPtBr(p.status)}
                      </Badge>
                    </div>

                    <p className="mt-2 font-mono text-xs font-semibold text-ink-muted tabular-nums">
                      Protocolo {p.protocolNumber}
                    </p>
                    <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-ink">
                      {p.summary}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs">
                    <span className="font-medium text-ink-muted tabular-nums">
                      Protocolado em {formatDateBR(p.protocolledAt)}
                    </span>
                    <Link
                      href={`/transparencia/projetos?q=${encodeURIComponent(p.protocolNumber)}`}
                      className="inline-flex items-center gap-1 font-bold text-civic-800 group-hover:text-legislative-700"
                    >
                      Detalhes
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1" role="tablist" aria-label="Matérias em tramitação">
              {propositions.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === propIndex}
                  aria-label={`Ir para matéria ${idx + 1}: ${p.protocolNumber}`}
                  onClick={() => scrollPropTo(idx)}
                  className="flex min-h-[32px] items-center px-1"
                >
                  <span
                    className={`block h-2 rounded-full transition-all duration-300 ${
                      idx === propIndex
                        ? "w-6 bg-civic-900"
                        : "w-2 bg-slate-300 hover:bg-slate-400"
                    }`}
                  />
                </button>
              ))}
            </div>

            <Link
              href="/transparencia/projetos"
              className="inline-flex items-center gap-1 text-xs font-bold text-civic-800 hover:underline sm:hidden"
            >
              Ver todas as matérias
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {/* Grid de Comissões Permanentes */}
      {showCommittees && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-civic-950 sm:text-lg">
              <Gavel className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Comissões Permanentes
            </h3>
            <Link
              href="/transparencia/comissoes"
              className="inline-flex items-center gap-1 text-xs font-bold text-civic-800 hover:underline"
            >
              Consultar pautas das comissões
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {committees.map((c) => (
              <Link
                key={c.id}
                href="/transparencia/comissoes"
                className="group flex flex-col justify-between rounded-2xl border border-line bg-surface-elevated p-5 shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-civic-300 hover:shadow-elevated"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="navy" className="text-xs font-extrabold">
                      {c.code}
                    </Badge>
                    {c.isMandatoryFirst && (
                      <Badge variant="green" dot>
                        1ª Obrigatória
                      </Badge>
                    )}
                  </div>

                  <h4 className="mt-3 text-sm font-extrabold leading-snug tracking-tight text-civic-950 group-hover:text-civic-700">
                    {c.name}
                  </h4>

                  {c.description && (
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-ink-muted">
                      {c.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-line/70 pt-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-ink-muted tabular-nums">
                    <Users className="h-3.5 w-3.5 text-civic-700" aria-hidden="true" />
                    {c.membersCount} membros
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-civic-800 group-hover:text-legislative-700">
                    Pautas
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

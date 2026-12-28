"use client";

import React, { useCallback, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Award, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { labelPtBr } from "@/lib/labels";

export interface HomeCouncilorItem {
  id: string;
  parliamentaryName: string;
  party: string;
  boardRole: string;
  isPartyLeader: boolean;
  biography: string | null;
  photoUrl?: string | null;
  committees: { code: string; name: string }[];
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^Ver\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CouncilorsCarousel({
  councilors,
  chamberName,
}: {
  councilors: HomeCouncilorItem[];
  chamberName: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const scrollToIndex = useCallback(
    (index: number) => {
      const track = trackRef.current;
      if (!track || councilors.length === 0) return;
      const bounded = (index + councilors.length) % councilors.length;
      const child = track.children[bounded] as HTMLElement | undefined;
      if (child) {
        track.scrollTo({
          left: child.offsetLeft - track.offsetLeft,
          behavior: "smooth",
        });
      }
      setActiveIndex(bounded);
    },
    [councilors.length]
  );

  const handleScroll = useCallback(() => {
    const track = trackRef.current;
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
    setActiveIndex(closest);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollToIndex(activeIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollToIndex(activeIndex - 1);
    }
  };

  if (councilors.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="sec-vereadores"
      aria-roledescription="carousel"
      onKeyDown={handleKeyDown}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="navy" dot>
            <Users className="h-3 w-3" aria-hidden="true" />
            Dimensão 20.1 • Parlamentares
          </Badge>
          <h2
            id="sec-vereadores"
            className="mt-2 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl"
          >
            Vereadores em Exercício
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Conheça a Mesa Diretora e os parlamentares que representam a população na {chamberName}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex - 1)}
            aria-label="Vereador anterior"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-civic-950 shadow-sm transition-all hover:border-civic-300 hover:bg-civic-50 active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex + 1)}
            aria-label="Próximo vereador"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-civic-950 shadow-sm transition-all hover:border-civic-300 hover:bg-civic-50 active:scale-95"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Galeria Horizontal Scroll-Snap */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2"
      >
        {councilors.map((v) => {
          const isBoard = v.boardRole !== "NONE";
          const isPresident = v.boardRole === "PRESIDENT";
          return (
            <article
              key={v.id}
              className={`group flex w-[84%] shrink-0 snap-start flex-col justify-between rounded-2xl border bg-surface-elevated p-5 shadow-card transition-all duration-200 hover:-translate-y-1 hover:shadow-elevated sm:w-[46%] lg:w-[24%] ${
                isBoard
                  ? "border-amber-200/90 hover:border-amber-400"
                  : "border-line hover:border-civic-300"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  {/* Foto oficial do vereador ou avatar tipográfico com anel institucional */}
                  {v.photoUrl?.trim() ? (
                    <div
                      className={`h-14 w-14 shrink-0 overflow-hidden rounded-2xl shadow-sm ring-2 ring-offset-2 ${
                        isPresident
                          ? "ring-amber-400"
                          : isBoard
                            ? "ring-sky-400"
                            : "ring-civic-200"
                      }`}
                    >
                      <Image
                        src={v.photoUrl.trim()}
                        alt={`Foto oficial de ${v.parliamentaryName}`}
                        width={56}
                        height={56}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div
                      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold tracking-tight shadow-sm ring-2 ring-offset-2 ${
                        isPresident
                          ? "bg-gradient-to-br from-amber-500 to-amber-700 text-white ring-amber-400"
                          : isBoard
                            ? "bg-gradient-to-br from-sky-600 to-civic-900 text-white ring-sky-400"
                            : "bg-gradient-to-br from-civic-800 to-civic-950 text-white ring-civic-200"
                      }`}
                      aria-hidden="true"
                    >
                      {getInitials(v.parliamentaryName)}
                    </div>
                  )}

                  <Badge variant="slate" className="font-bold">
                    {v.party}
                  </Badge>
                </div>

                <h3 className="mt-4 text-base font-extrabold tracking-tight text-civic-950 group-hover:text-civic-700">
                  {v.parliamentaryName}
                </h3>

                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {isBoard ? (
                    <Badge variant={isPresident ? "yellow" : "diamond"}>
                      <Award className="h-3 w-3" aria-hidden="true" />
                      {labelPtBr(v.boardRole)}
                    </Badge>
                  ) : (
                    <Badge variant="navy">Vereador</Badge>
                  )}
                  {v.isPartyLeader && <Badge variant="green">Líder</Badge>}
                </div>

                {v.biography && (
                  <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-ink-muted">
                    {v.biography}
                  </p>
                )}

                {v.committees.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {v.committees.map((c) => (
                      <span
                        key={c.code}
                        title={c.name}
                        className="rounded-md border border-line bg-surface-muted/80 px-2 py-0.5 text-[10px] font-bold text-civic-900"
                      >
                        {c.code}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-line/70 pt-3">
                <Link
                  href="/transparencia/vereadores"
                  className="inline-flex items-center gap-1 text-xs font-bold text-civic-800 transition-colors group-hover:text-legislative-700"
                >
                  Ver atuação parlamentar
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      {/* Dots + Link completo */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1" role="tablist" aria-label="Galeria de vereadores">
          {councilors.map((v, idx) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              aria-label={`Ver parlamentar ${idx + 1}: ${v.parliamentaryName}`}
              onClick={() => scrollToIndex(idx)}
              className="flex min-h-[32px] items-center px-1"
            >
              <span
                className={`block h-2 rounded-full transition-all duration-300 ${
                  idx === activeIndex
                    ? "w-6 bg-civic-900"
                    : "w-2 bg-slate-300 hover:bg-slate-400"
                }`}
              />
            </button>
          ))}
        </div>

        <Link
          href="/transparencia/vereadores"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 shadow-sm transition-colors hover:bg-civic-50"
        >
          Ver todos os {councilors.length} vereadores e relatórios
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

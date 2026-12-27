"use client";

import React from "react";
import { FileText, Scale, Send, ShieldCheck, Vote } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ScrollReveal } from "./ScrollReveal";

const STEPS = [
  {
    step: "01",
    title: "Protocolo Digital",
    description:
      "Cada projeto recebe numeração oficial e entra imediatamente em consulta pública com texto integral e autor.",
    icon: FileText,
    well: "bg-civic-50 text-civic-800 ring-civic-200/80",
    dot: "bg-civic-800",
  },
  {
    step: "02",
    title: "Despacho às Comissões",
    description:
      "A Presidência encaminha a matéria às Comissões Permanentes competentes com prazos regimentais acompanhados em tempo real.",
    icon: Send,
    well: "bg-sky-50 text-sky-700 ring-sky-200/80",
    dot: "bg-sky-600",
  },
  {
    step: "03",
    title: "Parecer e Voto Individual",
    description:
      "Cada membro da comissão registra seu voto e parecer técnico. A matéria só avança à pauta após a conclusão dos pareceres.",
    icon: Scale,
    well: "bg-amber-50 text-amber-700 ring-amber-200/80",
    dot: "bg-amber-600",
  },
  {
    step: "04",
    title: "Votação Nominal no Plenário",
    description:
      "Na Ordem do Dia, os vereadores registram presença e votam nominalmente com placar exibido ao vivo no Painel Eletrônico.",
    icon: Vote,
    well: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
    dot: "bg-emerald-600",
  },
  {
    step: "05",
    title: "Ata Publicada na Transparência",
    description:
      "Finalizada a ata oficial, votações nominais, lista de presenças e relatórios parlamentares são publicados automaticamente.",
    icon: ShieldCheck,
    well: "bg-legislative-50 text-legislative-700 ring-legislative-200/80",
    dot: "bg-legislative-700",
  },
];

export function LegislativeProcessTimeline() {
  return (
    <section
      aria-labelledby="sec-como-funciona"
      className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-8 lg:p-10"
    >
      <div className="max-w-2xl">
        <Badge variant="diamond" dot>
          Cidadania &amp; Controle Social
        </Badge>
        <h2
          id="sec-como-funciona"
          className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl"
        >
          Como Funciona o Processo Legislativo
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          Acompanhe passo a passo como nasce uma lei municipal, do protocolo inicial até a
          publicação oficial no Portal da Transparência.
        </p>
      </div>

      {/* Trilha em 5 etapas animadas em cascata ao rolar */}
      <div className="relative mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        {/* Linha conectora horizontal no Desktop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-10 right-10 top-11 hidden h-0.5 bg-gradient-to-r from-civic-200 via-sky-300 to-emerald-300 lg:block"
        />

        {STEPS.map((item, idx) => {
          const Icon = item.icon;
          return (
            <ScrollReveal
              key={item.step}
              variant="fade-up"
              delayMs={idx * 90}
              className="relative flex"
            >
              <div className="group flex w-full flex-col rounded-2xl border border-line/90 bg-surface p-5 transition-all duration-200 hover:-translate-y-1 hover:border-civic-300 hover:bg-white hover:shadow-elevated">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl ring-1 shadow-sm ${item.well}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-extrabold text-civic-900 ring-1 ring-line tabular-nums">
                    <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} aria-hidden="true" />
                    Etapa {item.step}
                  </span>
                </div>

                <h3 className="mt-4 text-base font-extrabold tracking-tight text-civic-950">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">{item.description}</p>
              </div>
            </ScrollReveal>
          );
        })}
      </div>
    </section>
  );
}

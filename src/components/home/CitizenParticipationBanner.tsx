import React from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, FileSearch, MessageSquare, ShieldCheck } from "lucide-react";

export function CitizenParticipationBanner({
  chamberName,
  radarUrl,
}: {
  chamberName: string;
  radarUrl: string;
}) {
  return (
    <section
      aria-labelledby="sec-participacao-cidada"
      className="bg-civic-hero relative overflow-hidden rounded-3xl border border-civic-800/70 p-6 text-white shadow-elevated sm:p-10"
    >
      <div
        aria-hidden="true"
        className="bg-civic-grid pointer-events-none absolute inset-0 opacity-60"
      />
      <div
        aria-hidden="true"
        className="ambient-orb pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl"
      />

      <div className="relative space-y-8">
        <div className="max-w-2xl space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-100">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Participação Cidadã &amp; Controle Social
          </span>
          <h2
            id="sec-participacao-cidada"
            className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
          >
            Exerça sua cidadania na {chamberName}
          </h2>
          <p className="text-sm leading-relaxed text-slate-200/95 sm:text-base">
            Envie pedidos de informação pela Lei de Acesso à Informação, registre manifestações na
            Ouvidoria ou audite nossos indicadores oficiais no Radar da Transparência.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Link
            href="/transparencia/esic"
            className="group flex flex-col justify-between rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-sky-300/50 hover:bg-white/[0.14]"
          >
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/30">
                <FileSearch className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-extrabold text-white">
                Pedido de Informação (e-SIC)
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                Solicite documentos e dados públicos com protocolo digital e acompanhamento do
                prazo legal da LAI.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-sky-200 group-hover:text-white">
              Registrar pedido e-SIC
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1"
                aria-hidden="true"
              />
            </span>
          </Link>

          <Link
            href="/transparencia/ouvidoria"
            className="group flex flex-col justify-between rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-emerald-300/50 hover:bg-white/[0.14]"
          >
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/30">
                <MessageSquare className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-extrabold text-white">Ouvidoria Legislativa</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                Canal independente para enviar sugestões, elogios, reclamações ou denúncias com
                opção de anonimato.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200 group-hover:text-white">
              Falar com a Ouvidoria
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1"
                aria-hidden="true"
              />
            </span>
          </Link>

          <a
            href={radarUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-amber-300/50 hover:bg-white/[0.14]"
          >
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-extrabold text-white">
                Radar da Transparência (Atricon)
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                Consulte a avaliação nacional dos Tribunais de Contas sobre os portais públicos
                brasileiros (PNTP 2026).
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-amber-200 group-hover:text-white">
              Acessar Radar Oficial
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}

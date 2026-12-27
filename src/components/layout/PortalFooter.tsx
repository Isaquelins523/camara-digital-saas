import React from "react";
import Link from "next/link";
import { formatDateBR } from "@/lib/format";

interface PortalFooterProps {
  chamber: {
    name: string;
    officialName: string;
    cnpj: string;
    address: string;
    phone: string;
    email: string;
    dpoName: string;
    dpoEmail: string;
    privacyPolicyUpdatedAt: Date | null;
    radarUrl: string;
  };
}

export function PortalFooter({ chamber }: PortalFooterProps) {
  return (
    <footer className="mt-16 border-t border-line bg-civic-950 text-slate-200">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3 lg:px-8">
        <div className="space-y-2">
          <p className="text-base font-bold text-white">{chamber.name}</p>
          <p className="text-xs text-slate-300">{chamber.officialName}</p>
          <p className="text-xs text-slate-300">CNPJ: {chamber.cnpj}</p>
          <p className="text-xs text-slate-300">{chamber.address}</p>
          <p className="text-xs text-slate-300">
            Tel.: {chamber.phone} • {chamber.email}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold text-white">Transparência & Controle Social</p>
          <ul className="space-y-1.5 text-xs">
            <li>
              <Link href="/transparencia" className="hover:text-white hover:underline">
                Portal da Transparência (PNTP 2026 — Selo Diamante)
              </Link>
            </li>
            <li>
              <Link href="/mapa-do-site" className="hover:text-white hover:underline">
                Mapa do Site e Acessibilidade WCAG 2.1 AA
              </Link>
            </li>
            <li>
              <a
                href={chamber.radarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white hover:underline"
              >
                Radar da Transparência Pública (Atricon)
              </a>
            </li>
            <li>
              <Link href="/login" className="hover:text-white hover:underline">
                Acesso Restrito — Vereadores, Mesa Diretora e Secretaria
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold text-white">LGPD — Proteção de Dados (Dim. 15)</p>
          <p className="text-xs text-slate-300">
            Encarregado de Dados (DPO): <strong className="text-white">{chamber.dpoName}</strong>
          </p>
          <p className="text-xs text-slate-300">Contato DPO: {chamber.dpoEmail}</p>
          {chamber.privacyPolicyUpdatedAt ? (
            <p className="text-xs text-slate-300">
              Política de Privacidade atualizada em {formatDateBR(chamber.privacyPolicyUpdatedAt)}
            </p>
          ) : (
            <p className="text-xs text-slate-300">
              Política de Privacidade: consulte o portal oficial da Câmara Municipal.
            </p>
          )}
          <p className="pt-2 text-[11px] text-slate-400">
            Plataforma Câmara Digital SaaS — Exclusivo Poder Legislativo Municipal.
          </p>
        </div>
      </div>
    </footer>
  );
}

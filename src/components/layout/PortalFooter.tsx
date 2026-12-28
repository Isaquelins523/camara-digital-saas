import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Award,
  Building2,
  ExternalLink,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { formatDateBR } from "@/lib/format";

interface PortalFooterProps {
  chamber: {
    name: string;
    officialName: string;
    cnpj: string;
    address: string;
    phone: string;
    email: string;
    logoUrl?: string | null;
    dpoName: string;
    dpoEmail: string;
    privacyPolicyUpdatedAt: Date | null;
    radarUrl: string;
  };
}

export function PortalFooter({ chamber }: PortalFooterProps) {
  const logoSrc = chamber.logoUrl?.trim() || null;

  return (
    <footer className="mt-20 border-t border-civic-800/60 bg-civic-950 text-slate-200">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-12">
          {/* Coluna 1: Identidade Institucional */}
          <div className="space-y-4 md:col-span-5">
            <div className="flex items-center gap-3">
              {logoSrc ? (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 ring-1 ring-white/20">
                  <Image
                    src={logoSrc}
                    alt={`Brasão oficial de ${chamber.name}`}
                    width={40}
                    height={40}
                    unoptimized
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/15">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <div>
                <p className="text-base font-extrabold tracking-tight text-white">
                  {chamber.name}
                </p>
                <p className="text-xs text-slate-300">{chamber.officialName}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs leading-relaxed text-slate-300">
              <p className="font-mono text-slate-200">CNPJ: {chamber.cnpj}</p>
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span>{chamber.address}</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <span>{chamber.phone}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span>{chamber.email}</span>
              </p>
            </div>
          </div>

          {/* Coluna 2: Transparência & Acesso Rápido */}
          <div className="space-y-3 md:col-span-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Transparência & Controle Social
            </p>
            <ul className="space-y-2.5 text-sm text-slate-200">
              <li>
                <Link
                  href="/transparencia"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Portal da Transparência
                </Link>
              </li>
              <li>
                <Link
                  href="/transparencia/esic"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Pedido de Informação (e-SIC)
                </Link>
              </li>
              <li>
                <Link
                  href="/transparencia/ouvidoria"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Ouvidoria Legislativa
                </Link>
              </li>
              <li>
                <Link
                  href="/mapa-do-site"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Mapa do Site e Acessibilidade
                </Link>
              </li>
              <li>
                <a
                  href={chamber.radarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 transition-colors hover:text-white hover:underline"
                >
                  Radar da Transparência (Atricon)
                  <ExternalLink className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                </a>
              </li>
              <li>
                <Link
                  href="/login"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Acesso Interno
                </Link>
              </li>
            </ul>
          </div>

          {/* Coluna 3: LGPD & Selos de Conformidade */}
          <div className="space-y-4 md:col-span-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Proteção de Dados & Conformidade
            </p>

            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                PNTP 2026 • Selo Diamante
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-200">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                LGPD & WCAG 2.1 AA
              </span>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-xs leading-relaxed text-slate-300 space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-sky-300" aria-hidden="true" />
                Encarregado de Dados (DPO)
              </p>
              <p>
                <strong className="text-white">{chamber.dpoName}</strong>
              </p>
              <p>Contato: {chamber.dpoEmail}</p>
              {chamber.privacyPolicyUpdatedAt ? (
                <p className="text-slate-400">
                  Política de Privacidade atualizada em {formatDateBR(chamber.privacyPolicyUpdatedAt)}
                </p>
              ) : (
                <p className="text-slate-400">
                  Política de Privacidade disponível na seção LGPD do Portal.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-400">
          <p>
            © {new Date().getFullYear()} {chamber.name}. Todos os direitos reservados.
          </p>
          <p>Portal Oficial do Poder Legislativo Municipal • Dados Abertos e Auditáveis.</p>
        </div>
      </div>
    </footer>
  );
}

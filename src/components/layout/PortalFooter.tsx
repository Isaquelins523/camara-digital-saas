import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Award,
  Building2,
  Clock,
  ExternalLink,
  Instagram,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Youtube,
} from "lucide-react";
import { formatDateBR } from "@/lib/format";
import { CookieConsentBar } from "./CookieConsentBar";

interface PortalFooterProps {
  chamber: {
    name: string;
    officialName: string;
    cnpj: string;
    address: string;
    phone: string;
    email: string;
    officeHours?: string | null;
    instagramUrl?: string | null;
    youtubeChannelUrl?: string | null;
    officialGazetteUrl?: string | null;
    esicEmail?: string | null;
    ouvidoriaEmail?: string | null;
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
          {/* Coluna 1: Identidade Institucional, Horário, Contatos & Redes */}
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
              {chamber.officeHours && (
                <p className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>Atendimento: {chamber.officeHours}</span>
                </p>
              )}
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <span>{chamber.phone}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span className="break-all">Atendimento: {chamber.email}</span>
              </p>
              {chamber.esicEmail && (
                <p className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span className="break-all">e-SIC: {chamber.esicEmail}</span>
                </p>
              )}
              {chamber.ouvidoriaEmail && (
                <p className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span className="break-all">Ouvidoria: {chamber.ouvidoriaEmail}</span>
                </p>
              )}
            </div>

            {(chamber.officialGazetteUrl || chamber.instagramUrl || chamber.youtubeChannelUrl) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {chamber.officialGazetteUrl && (
                  <a
                    href={chamber.officialGazetteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  >
                    Diário Oficial
                    <ExternalLink className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  </a>
                )}
                {chamber.instagramUrl && (
                  <a
                    href={chamber.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  >
                    <Instagram className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    Instagram
                  </a>
                )}
                {chamber.youtubeChannelUrl && (
                  <a
                    href={chamber.youtubeChannelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  >
                    <Youtube className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    TV Câmara / YouTube
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Coluna 2: Atalhos Institucionais & Transparência */}
          <div className="space-y-3 md:col-span-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Transparência &amp; Institucional
            </p>
            <ul className="space-y-2 text-sm text-slate-200">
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
                  href="/institucional"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Institucional e Mesa Diretora
                </Link>
              </li>
              <li>
                <Link
                  href="/noticias"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Notícias e Comunicados
                </Link>
              </li>
              <li>
                <Link
                  href="/transparencia/carta-de-servicos"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Carta de Serviços ao Usuário
                </Link>
              </li>
              <li>
                <Link
                  href="/transparencia/faq"
                  className="transition-colors hover:text-white hover:underline"
                >
                  Perguntas Frequentes (FAQ)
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

          {/* Coluna 3: LGPD, Conformidade & Documentos Legais */}
          <div className="space-y-4 md:col-span-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Proteção de Dados &amp; Conformidade
            </p>

            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                PNTP 2026 • Selo Diamante
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-200">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                LGPD &amp; WCAG 2.1 AA
              </span>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-xs leading-relaxed text-slate-300">
              <p className="flex items-center gap-1.5 font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-sky-300" aria-hidden="true" />
                Encarregado de Dados (DPO)
              </p>
              <p>
                <strong className="text-white">{chamber.dpoName}</strong>
              </p>
              <p className="break-all">Contato: {chamber.dpoEmail}</p>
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

            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-slate-300">
              <Link
                href="/politica-de-privacidade"
                className="transition-colors hover:text-white hover:underline"
              >
                Política de Privacidade
              </Link>
              <Link
                href="/politica-de-cookies"
                className="transition-colors hover:text-white hover:underline"
              >
                Política de Cookies
              </Link>
              <Link
                href="/termos-de-uso"
                className="transition-colors hover:text-white hover:underline"
              >
                Termos de Uso
              </Link>
            </div>
          </div>
        </div>

        {/* Faixa discreta de Preferências de Cookies integrada ao rodapé (sem sobreposição flutuante) */}
        <CookieConsentBar />

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-400">
          <p>
            © {new Date().getFullYear()} {chamber.name}. Todos os direitos reservados.
          </p>
          <p>Portal Oficial do Poder Legislativo Municipal • Dados Abertos e Auditáveis.</p>
        </div>
      </div>
    </footer>
  );
}

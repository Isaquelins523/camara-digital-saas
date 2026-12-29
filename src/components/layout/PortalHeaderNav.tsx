"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Landmark,
  LayoutDashboard,
  LogIn,
  Menu,
  Newspaper,
  ShieldCheck,
  Tv,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";

interface PortalHeaderNavProps {
  radarUrl: string;
  sessionRoleShort: string | null;
}

export function PortalHeaderNav({ radarUrl, sessionRoleShort }: PortalHeaderNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* Navegação Desktop (1 linha limpa com todos os atalhos de 1º nível PNTP) */}
      <nav
        id="navegacao-principal"
        aria-label="Navegação principal"
        className="hidden items-center gap-2 md:flex"
      >
        {/* PNTP Essencial 1.2: Acesso à Transparência em destaque no 1º nível */}
        <Link
          href="/transparencia"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-legislative-700 px-4 py-2 text-sm font-bold text-white shadow-sm transition-all hover:bg-legislative-800 hover:shadow-glow-emerald active:scale-[0.98]"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Portal da Transparência
        </Link>

        {/* PNTP 2.9: Link direto no 1º nível para o Radar da Transparência (Atricon) */}
        <a
          href={radarUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-civic-200/80 bg-civic-50/70 px-3.5 py-2 text-sm font-semibold text-civic-900 transition-colors hover:bg-civic-100"
        >
          Radar da Transparência
          <ExternalLink className="h-3.5 w-3.5 text-civic-700" aria-hidden="true" />
        </a>

        <Link
          href="/institucional"
          className="hidden min-h-[44px] items-center gap-1.5 rounded-xl border border-transparent px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink lg:inline-flex"
        >
          <Landmark className="h-4 w-4" aria-hidden="true" />
          Institucional
        </Link>

        <Link
          href="/noticias"
          className="hidden min-h-[44px] items-center gap-1.5 rounded-xl border border-transparent px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink xl:inline-flex"
        >
          <Newspaper className="h-4 w-4" aria-hidden="true" />
          Notícias
        </Link>

        <Link
          href="/painel-tv"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-transparent px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <Tv className="h-4 w-4" aria-hidden="true" />
          Plenário ao Vivo
        </Link>

        {sessionRoleShort ? (
          <div className="ml-1 flex items-center gap-2 border-l border-line pl-3">
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-civic-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:bg-civic-800 active:scale-[0.98]"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              Painel ({sessionRoleShort})
            </Link>
            <LogoutButton className="min-h-[44px]" />
          </div>
        ) : (
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-sm font-semibold text-ink shadow-sm transition-colors hover:bg-surface-muted"
          >
            <LogIn className="h-4 w-4 text-civic-800" aria-hidden="true" />
            Acesso Interno
          </Link>
        )}
      </nav>

      {/* Ações Mobile Compactas: Transparência em destaque + Menu Gaveta */}
      <div className="flex shrink-0 items-center gap-1.5 md:hidden">
        <Link
          href="/transparencia"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-legislative-700 px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-legislative-800"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Transparência</span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="menu-mobile-portal"
          aria-label={mobileOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface-elevated text-ink shadow-sm transition-colors hover:bg-surface-muted"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Menu Mobile Expandido (em fluxo normal, sem sobrepor tabela/conteúdo) */}
      {mobileOpen && (
        <nav
          id="menu-mobile-portal"
          aria-label="Menu móvel"
          className="w-full basis-full border-t border-line/80 pt-3 pb-1 md:hidden"
        >
          <div className="flex flex-col gap-2">
            <Link
              href="/transparencia"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-between rounded-xl bg-legislative-50 px-3.5 py-2.5 text-sm font-bold text-legislative-800 border border-legislative-200/80"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Portal da Transparência (PNTP 2026)
              </span>
            </Link>

            <a
              href={radarUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-between rounded-xl border border-civic-200/80 bg-civic-50/70 px-3.5 py-2.5 text-sm font-semibold text-civic-900"
            >
              <span>Radar da Transparência (Atricon)</span>
              <ExternalLink className="h-4 w-4 text-civic-700" aria-hidden="true" />
            </a>

            <Link
              href="/institucional"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm font-semibold text-ink"
            >
              <Landmark className="h-4 w-4 text-civic-700" aria-hidden="true" />
              Institucional e Mesa Diretora
            </Link>

            <Link
              href="/noticias"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm font-semibold text-ink"
            >
              <Newspaper className="h-4 w-4 text-civic-700" aria-hidden="true" />
              Notícias e Comunicados
            </Link>

            <Link
              href="/painel-tv"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm font-semibold text-ink"
            >
              <Tv className="h-4 w-4 text-civic-700" aria-hidden="true" />
              Plenário ao Vivo (Painel Eletrônico)
            </Link>

            {sessionRoleShort ? (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-civic-900 px-3 py-2 text-sm font-semibold text-white"
                >
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  Painel ({sessionRoleShort})
                </Link>
                <LogoutButton className="min-h-[44px] w-full justify-center" />
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-civic-900 px-3.5 py-2.5 text-sm font-semibold text-white"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Acesso Interno (Vereadores e Secretaria)
              </Link>
            )}
          </div>
        </nav>
      )}
    </>
  );
}

import React from "react";
import Link from "next/link";
import {
  Building2,
  ExternalLink,
  LayoutDashboard,
  LogIn,
  ShieldCheck,
} from "lucide-react";
import type { SessionPayload } from "@/lib/jwt";
import { getRoleLabel } from "@/lib/rbac";
import { LogoutButton } from "@/components/auth/LogoutButton";

interface PortalHeaderProps {
  chamber: {
    name: string;
    municipality: string;
    state: string;
    radarUrl: string;
  };
  session: SessionPayload | null;
}

export function PortalHeader({ chamber, session }: PortalHeaderProps) {
  return (
    <header className="border-b border-line bg-surface-elevated shadow-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-civic-900 text-white shadow-sm">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-extrabold leading-tight text-civic-950 sm:text-lg">
              {chamber.name}
            </p>
            <p className="text-xs font-medium text-ink-muted">
              Poder Legislativo Municipal • {chamber.municipality}
              {chamber.state ? ` — ${chamber.state}` : ""}
            </p>
          </div>
        </Link>

        <nav
          id="navegacao-principal"
          aria-label="Navegação principal"
          className="flex flex-wrap items-center gap-2"
        >
          {/* PNTP Essencial 1.2: Acesso à Transparência em destaque no 1º nível */}
          <Link
            href="/transparencia"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-legislative-700 px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-legislative-800"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Portal da Transparência
          </Link>

          {/* PNTP 2.9: Link direto no 1º nível para o Radar da Transparência (Atricon) */}
          <a
            href={chamber.radarUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-civic-200 bg-civic-50 px-3 py-2 text-sm font-semibold text-civic-900 transition-colors hover:bg-civic-100"
          >
            Radar da Transparência
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          {session ? (
            <div className="flex items-center gap-2">
              <Link
                href="/dashboard"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-civic-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-civic-800"
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                Painel ({getRoleLabel(session.role).split(" ")[0]})
              </Link>
              <LogoutButton />
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Acesso Interno
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

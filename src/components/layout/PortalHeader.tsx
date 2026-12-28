import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Building2 } from "lucide-react";
import type { SessionPayload } from "@/lib/jwt";
import { getRoleLabel } from "@/lib/rbac";
import { PortalHeaderNav } from "./PortalHeaderNav";

interface PortalHeaderProps {
  chamber: {
    name: string;
    municipality: string;
    state: string;
    radarUrl: string;
    logoUrl?: string | null;
  };
  session: SessionPayload | null;
}

export function PortalHeader({ chamber, session }: PortalHeaderProps) {
  const sessionRoleShort = session ? getRoleLabel(session.role).split(" ")[0] : null;
  const logoSrc = chamber.logoUrl?.trim() || null;

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-3 md:flex-initial">
          {logoSrc ? (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line/80 bg-white p-1 shadow-sm sm:h-11 sm:w-11">
              <Image
                src={logoSrc}
                alt={`Brasão oficial de ${chamber.name}`}
                width={44}
                height={44}
                unoptimized
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-civic-900 to-civic-800 text-white shadow-sm ring-1 ring-civic-950/10 sm:h-11 sm:w-11">
              <Building2 className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-tight text-civic-950 sm:text-base lg:text-lg">
              {chamber.name}
            </p>
            <p className="truncate text-[11px] font-medium text-ink-muted sm:text-xs">
              Poder Legislativo Municipal • {chamber.municipality}
              {chamber.state ? ` — ${chamber.state}` : ""}
            </p>
          </div>
        </Link>

        <PortalHeaderNav radarUrl={chamber.radarUrl} sessionRoleShort={sessionRoleShort} />
      </div>
    </header>
  );
}

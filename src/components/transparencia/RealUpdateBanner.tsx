import React from "react";
import Link from "next/link";
import { Award, CalendarClock, ExternalLink } from "lucide-react";
import { formatDateTimeBR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

export function RealUpdateBanner({
  pntpCodes,
  title,
  subtitle,
  lastRealUpdatedAt,
  radarUrl,
  criterionLinks = true,
}: {
  pntpCodes: string[];
  title: string;
  subtitle: string;
  lastRealUpdatedAt: Date;
  radarUrl?: string;
  criterionLinks?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface-elevated p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {pntpCodes.map((code) =>
              criterionLinks && /^\d+\.\d+$/.test(code) ? (
                <Link key={code} href={`/transparencia/criterio/${code}`}>
                  <Badge variant="diamond" className="hover:bg-sky-200">
                    <Award className="h-3 w-3" aria-hidden="true" />
                    PNTP {code}
                  </Badge>
                </Link>
              ) : (
                <Badge key={code} variant="navy">
                  {code}
                </Badge>
              )
            )}
            <Badge variant="green">Acesso Livre sem Login</Badge>
          </div>

          <h1 className="text-2xl font-extrabold text-civic-950 sm:text-3xl">{title}</h1>
          <p className="text-sm text-ink-muted">{subtitle}</p>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-950">
            <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>
              Última atualização real:{" "}
              <strong className="font-bold">{formatDateTimeBR(lastRealUpdatedAt)}</strong>
            </span>
          </div>

          {radarUrl && (
            <a
              href={radarUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-civic-200 bg-civic-50 px-3 py-1.5 text-xs font-bold text-civic-900 hover:bg-civic-100"
            >
              Radar da Transparência (Atricon 2.9)
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

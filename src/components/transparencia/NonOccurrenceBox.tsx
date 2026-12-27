import React from "react";
import { FileCheck2, ShieldCheck } from "lucide-react";
import { formatDateTimeBR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

export interface NonOccurrenceBoxItem {
  id: string;
  criterionCode: string;
  referencePeriod: string;
  year: number;
  justification: string;
  declaredAt: Date | string;
  documentHash: string;
  declaredByUser?: { name: string; role: string } | null;
}

/**
 * Componente institucional dedicado de Declaração Formal de Não Ocorrência (PNTP 2026).
 * Sempre renderizado SEPARADO das tabelas de dados ativos.
 */
export function NonOccurrenceBox({
  declarations,
  title = "Declaração Formal de Não Ocorrência no Período",
}: {
  declarations: NonOccurrenceBoxItem[];
  title?: string;
}) {
  if (!declarations || declarations.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={title}
      className="mt-8 space-y-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
            <FileCheck2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold tracking-tight text-sky-950">{title}</h2>
        </div>
        <Badge variant="diamond" dot>
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Registro Institucional Auditado
        </Badge>
      </div>

      <div className="space-y-3">
        {declarations.map((decl) => (
          <article
            key={decl.id}
            className="rounded-xl border border-sky-200/80 bg-white p-4 text-sm shadow-sm sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="navy">Critério PNTP {decl.criterionCode}</Badge>
                <span className="font-semibold text-civic-950 tabular-nums">
                  Competência: {decl.referencePeriod}
                </span>
              </div>
              <span className="text-xs text-ink-muted tabular-nums">
                Declarado em <strong>{formatDateTimeBR(decl.declaredAt)}</strong>
              </span>
            </div>

            <p className="mt-3 leading-relaxed text-ink">{decl.justification}</p>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line/50 pt-2.5 text-xs text-ink-muted">
              <span>
                Responsável legal:{" "}
                <strong className="text-ink">
                  {decl.declaredByUser?.name ?? "Controle Interno / Transparência"}
                </strong>
              </span>
              <span className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-ink">
                SHA-256: {decl.documentHash.slice(0, 24)}…
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

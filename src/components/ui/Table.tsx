import React from "react";
import { cn } from "@/lib/utils";

/**
 * Tabela HTML semântica acessível (PNTP Item 1 — Disponibilidade em tabela estruturada).
 */
export function DataTable({
  caption,
  children,
  className,
}: {
  caption?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-x-auto rounded-2xl border border-line bg-surface-elevated shadow-card",
        className
      )}
    >
      <table className="min-w-full divide-y divide-line text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-600">
      {children}
    </thead>
  );
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return (
    <tbody className="divide-y divide-line/80 bg-surface-elevated text-ink">
      {children}
    </tbody>
  );
}

export function TableRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <tr className={cn("transition-colors hover:bg-civic-50/40", className)}>
      {children}
    </tr>
  );
}

export function TableHeaderCell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th scope="col" className={cn("whitespace-nowrap px-4 py-3.5 font-bold", className)}>
      {children}
    </th>
  );
}

export function TableCell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <td className={cn("px-4 py-3.5 align-top leading-relaxed tabular-nums", className)}>
      {children}
    </td>
  );
}

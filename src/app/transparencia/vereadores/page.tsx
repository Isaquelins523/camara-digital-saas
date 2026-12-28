import React from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { parseTransparencyFilters, queryVereadores } from "@/lib/pntp/queries";
import { labelCommitteeMemberRole, labelPtBr } from "@/lib/labels";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { TransparencyFiltersBar } from "@/components/transparencia/TransparencyFiltersBar";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

export const dynamic = "force-dynamic";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export default async function VereadoresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [chamber, sp] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) notFound();

  const filters = parseTransparencyFilters(sp);
  const { rows, lastRealUpdatedAt } = await queryVereadores(chamber.id, filters);

  return (
    <TransparencyShell
      currentSlug="vereadores"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Vereadores (20.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["20.1"]}
        title="20.1 — Vereadores, Mesa Diretora e Comissões"
        subtitle={`Relação oficial dos parlamentares da ${chamber.name} com partido, Mesa Diretora e comissões permanentes.`}
        lastRealUpdatedAt={lastRealUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <TransparencyFiltersBar
        actionPath="/transparencia/vereadores"
        dataset="vereadores"
        filters={filters}
        showYear={false}
        searchPlaceholder="Buscar por nome parlamentar, partido ou comissão..."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((v) => {
          const photoSrc = v.photoUrl?.trim() || null;
          return (
            <Card key={v.id}>
              <CardContent className="flex items-start gap-3.5 pt-5">
                {photoSrc ? (
                  <Image
                    src={photoSrc}
                    alt={`Foto oficial de ${v.parliamentaryName}`}
                    width={48}
                    height={48}
                    unoptimized
                    className="h-12 w-12 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-civic-900 text-sm font-extrabold text-white"
                  >
                    {getInitials(v.parliamentaryName)}
                  </div>
                )}
                <div className="min-w-0 space-y-1.5">
                  <p className="font-bold text-civic-950">{v.parliamentaryName}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="navy">{v.party}</Badge>
                    {v.boardRole !== "NONE" && <Badge variant="diamond">{labelPtBr(v.boardRole)}</Badge>}
                    {v.isPartyLeader && <Badge variant="green">Líder</Badge>}
                  </div>
                  {v.biography && <p className="text-xs text-ink-muted">{v.biography}</p>}
                  <p className="text-xs text-ink-muted">
                    Comissões:{" "}
                    {v.committeeMemberships.length > 0
                      ? v.committeeMemberships.map((m) => m.committee.code).join(", ")
                      : "Não integra comissões"}
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <DataTable caption="Tabela estruturada dos vereadores em exercício (PNTP 20.1)">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Vereador(a)</TableHeaderCell>
            <TableHeaderCell>Partido</TableHeaderCell>
            <TableHeaderCell>Mesa Diretora</TableHeaderCell>
            <TableHeaderCell>Legislatura</TableHeaderCell>
            <TableHeaderCell>Comissões</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((v) => (
            <TableRow key={v.id}>
              <TableCell className="font-bold">{v.parliamentaryName}</TableCell>
              <TableCell>{v.party}</TableCell>
              <TableCell>{labelPtBr(v.boardRole)}</TableCell>
              <TableCell>{v.legislature}</TableCell>
              <TableCell className="text-xs">
                {v.committeeMemberships
                  .map((m) => `${m.committee.code} (${labelCommitteeMemberRole(m.role)})`)
                  .join(", ") || "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </DataTable>
    </TransparencyShell>
  );
}

import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Award, CalendarClock, CheckCircle2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { calculatePntpDiamondScore } from "@/lib/pntp/score";
import { formatDateTimeBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { NonOccurrenceBox } from "@/components/transparencia/NonOccurrenceBox";

export const dynamic = "force-dynamic";

const SEVERITY_BADGE = {
  GREEN: "green",
  YELLOW: "yellow",
  ORANGE: "orange",
  RED: "red",
} as const;

export default async function CriterioDeepLinkPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [chamber, routeParams] = await Promise.all([getCurrentChamber(), params]);
  if (!chamber) {
    notFound();
  }

  const code = decodeURIComponent(routeParams.code).trim();
  const scorecard = await calculatePntpDiamondScore(chamber.id);
  const item = scorecard.criteria.find((c) => c.code === code);

  if (!item) {
    notFound();
  }

  const declarations = await prisma.nonOccurrenceDeclaration.findMany({
    where: {
      chamberId: chamber.id,
      criterionCode: code,
      isActive: true,
    },
    include: { declaredByUser: { select: { name: true, role: true } } },
    orderBy: { declaredAt: "desc" },
  });

  return (
    <TransparencyShell
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: `Critério PNTP ${item.code}` },
      ]}
    >
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="diamond">
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                Critério PNTP {item.code}
              </Badge>
              <Badge variant={item.level === "ESSENTIAL" ? "navy" : "slate"}>{labelPtBr(item.level)}</Badge>
              <Badge variant={SEVERITY_BADGE[item.alertStatus]}>{labelPtBr(item.alertStatus)}</Badge>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
              <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Atualização real: {formatDateTimeBR(item.lastRealUpdatedAt)}
            </span>
          </div>

          <CardTitle className="mt-3 text-2xl">{item.title}</CardTitle>
          <CardDescription>
            Dimensão {item.dimension} — {item.dimensionName} • Setor responsável:{" "}
            <strong>{item.ownerSector}</strong> • SLA: {item.slaDays} dias.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-line bg-surface-muted/50 p-3 text-center">
              <p className="text-xs text-ink-muted">Disponibilidade (30%)</p>
              <p className="mt-1 text-xl font-extrabold text-civic-950">
                {item.breakdown.availability}/30
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-3 text-center">
              <p className="text-xs text-ink-muted">Atualidade (30%)</p>
              <p className="mt-1 text-xl font-extrabold text-civic-950">
                {item.breakdown.timeliness}/30
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-3 text-center">
              <p className="text-xs text-ink-muted">Série Histórica (20%)</p>
              <p className="mt-1 text-xl font-extrabold text-civic-950">
                {item.breakdown.history}/20
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-3 text-center">
              <p className="text-xs text-ink-muted">Gravação (10%)</p>
              <p className="mt-1 text-xl font-extrabold text-civic-950">
                {item.breakdown.exportReports}/10
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted/50 p-3 text-center">
              <p className="text-xs text-ink-muted">Filtros (10%)</p>
              <p className="mt-1 text-xl font-extrabold text-civic-950">
                {item.breakdown.specificFilters}/10
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              Pontuação Auditada deste Critério: {item.totalScore}% (Próximo vencimento:{" "}
              {formatDateTimeBR(item.nextDueAt)})
            </div>

            <Link
              href={item.routeSlug}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-civic-900 px-4 py-2 text-sm font-bold text-white hover:bg-civic-800"
            >
              Abrir Tela de Consulta ({item.routeSlug})
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </CardContent>
      </Card>

      <NonOccurrenceBox declarations={declarations} />
    </TransparencyShell>
  );
}

import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Gavel,
  Landmark,
  MessageSquare,
  Package,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { formatCurrencyBRL, formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { GROUP_LABELS, TRANSPARENCY_ROUTES, type TransparencyGroup } from "@/lib/pntp/catalog";
import { calculatePntpDiamondScore } from "@/lib/pntp/score";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { NonOccurrenceBox } from "@/components/transparencia/NonOccurrenceBox";

export const dynamic = "force-dynamic";

const SEVERITY_BADGE = {
  GREEN: "green",
  YELLOW: "yellow",
  ORANGE: "orange",
  RED: "red",
} as const;

const GROUP_STYLES: Record<
  TransparencyGroup,
  { icon: typeof ShieldCheck; well: string; badge: string }
> = {
  ESSENCIAIS: {
    icon: ShieldCheck,
    well: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
    badge: "Obrigatórios",
  },
  FINANCEIRO_CONTRATOS: {
    icon: Landmark,
    well: "bg-civic-50 text-civic-800 ring-civic-200/80",
    badge: "Execução Orçamentária",
  },
  CONTROLE_SOCIAL_LGPD: {
    icon: MessageSquare,
    well: "bg-sky-50 text-sky-700 ring-sky-200/80",
    badge: "Cidadania & LGPD",
  },
  LEGISLATIVO_DIM20: {
    icon: Gavel,
    well: "bg-amber-50 text-amber-700 ring-amber-200/80",
    badge: "Dimensão 20",
  },
  GESTAO_INTERNA: {
    icon: Package,
    well: "bg-slate-100 text-slate-700 ring-slate-200/90",
    badge: "Patrimônio & Frota",
  },
};

export default async function TransparenciaPage() {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    notFound();
  }

  const chamberId = chamber.id;

  const [
    scorecard,
    duodecimos,
    expenses,
    rgfReports,
    contracts,
    nonOccurrences,
    esicCount,
    ombudsmanCount,
  ] = await Promise.all([
    calculatePntpDiamondScore(chamberId),
    prisma.duodecimoRevenue.findMany({
      where: { chamberId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
      take: 6,
    }),
    prisma.expense.findMany({
      where: { chamberId },
      orderBy: [{ year: "desc" }, { empenhoDate: "desc" }],
      include: { procurement: { select: { processNumber: true, modality: true } } },
      take: 5,
    }),
    prisma.fiscalReport.findMany({
      where: { chamberId, type: "RGF" },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    prisma.contract.findMany({
      where: { chamberId },
      orderBy: { startDate: "desc" },
      take: 4,
    }),
    prisma.nonOccurrenceDeclaration.findMany({
      where: { chamberId, isActive: true },
      include: { declaredByUser: { select: { name: true, role: true } } },
      orderBy: { declaredAt: "desc" },
    }),
    prisma.esicRequest.count({ where: { chamberId } }),
    prisma.ombudsmanManifestation.count({ where: { chamberId } }),
  ]);

  const essentialCriteria = scorecard.criteria.filter((c) => c.level === "ESSENTIAL");
  const latestRealUpdate = scorecard.criteria.reduce<Date | null>((acc, cur) => {
    if (!acc || cur.lastRealUpdatedAt > acc) return cur.lastRealUpdatedAt;
    return acc;
  }, null);

  const groups: TransparencyGroup[] = [
    "ESSENCIAIS",
    "FINANCEIRO_CONTRATOS",
    "CONTROLE_SOCIAL_LGPD",
    "LEGISLATIVO_DIM20",
    "GESTAO_INTERNA",
  ];

  // Cálculo do Anel SVG de Pontuação PNTP 2026
  const scorePct = Math.max(0, Math.min(100, scorecard.overallScorePercent));
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - scorePct / 100);

  return (
    <TransparencyShell
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Portal da Transparência (PNTP 2026)" },
      ]}
    >
      {/* Cabeçalho Institucional + Termômetro / Anel SVG Selo Diamante */}
      <section className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-3 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="diamond" dot>
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                {scorecard.sealLabel}
              </Badge>
              <Badge variant="green" dot>
                Acesso Livre sem Login (Critério 1.1)
              </Badge>
              <Badge variant="navy">
                <Building2 className="h-3 w-3" aria-hidden="true" />
                Poder Legislativo Municipal
              </Badge>
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl lg:text-4xl">
              Portal da Transparência — {chamber.name}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-base">
              Consulte receitas de duodécimos, despesas, licitações, contratos, folha de pagamento,
              atos legislativos e patrimônio em dados abertos conforme a Cartilha PNTP 2026.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200/90 bg-emerald-50/90 px-3.5 py-2 text-xs font-medium text-emerald-950 tabular-nums">
                <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Última atualização real:{" "}
                <strong className="font-bold">{formatDateBR(latestRealUpdate)}</strong>
              </div>

              <a
                href={chamber.radarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-civic-200 bg-civic-50 px-4 py-2 text-xs font-bold text-civic-900 transition-colors hover:bg-civic-100"
              >
                Radar da Transparência (Atricon — 2.9)
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Anel SVG de Pontuação PNTP 2026 */}
          <div className="flex items-center gap-5 rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50/90 via-white to-emerald-50/70 p-5 lg:col-span-4">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
              <svg
                viewBox="0 0 100 100"
                className="h-24 w-24 -rotate-90"
                role="img"
                aria-label={`Pontuação PNTP 2026: ${scorePct.toFixed(1)}%`}
              >
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="9"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-lg font-extrabold tracking-tight text-civic-950 tabular-nums">
                  {scorePct.toFixed(0)}%
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800">
                  PNTP
                </span>
              </div>
            </div>

            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-sky-800">
                Índice de Transparência
              </p>
              <p className="text-base font-extrabold tracking-tight text-civic-950">
                Selo Diamante 2026
              </p>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-xs font-bold text-emerald-900 tabular-nums">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {scorecard.essentialsCompliant}/{scorecard.essentialsTotal} Essenciais
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Catálogo Bento das 26 Consultas Públicas nas 5 Dimensões */}
      <section className="mt-10" aria-labelledby="titulo-catalogo">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="titulo-catalogo"
              className="text-xl font-extrabold tracking-tight text-civic-950 sm:text-2xl"
            >
              Consultas Públicas por Dimensão PNTP 2026
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {TRANSPARENCY_ROUTES.length} áreas dedicadas com série histórica (2023–2026), filtros
              específicos e exportação em formatos abertos.
            </p>
          </div>
          <Badge variant="navy" className="tabular-nums">
            {TRANSPARENCY_ROUTES.length} Áreas Dedicadas
          </Badge>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {groups.map((grp) => {
            const items = TRANSPARENCY_ROUTES.filter((r) => r.group === grp);
            const meta = GROUP_STYLES[grp];
            const Icon = meta.icon;
            return (
              <Card
                key={grp}
                className={`flex flex-col hover:shadow-elevated ${
                  grp === "LEGISLATIVO_DIM20" ? "lg:col-span-2" : ""
                }`}
              >
                <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${meta.well}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <CardTitle className="text-sm sm:text-base">{GROUP_LABELS[grp]}</CardTitle>
                      <p className="text-[11px] font-medium text-ink-muted">{meta.badge}</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold text-ink-muted tabular-nums">
                    {items.length}
                  </span>
                </CardHeader>
                <CardContent
                  className={
                    grp === "LEGISLATIVO_DIM20"
                      ? "grid gap-1.5 pt-3 sm:grid-cols-2"
                      : "space-y-1.5 pt-3"
                  }
                >
                  {items.map((item) => (
                    <Link
                      key={item.slug}
                      href={item.href}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-transparent px-3 py-2 text-xs font-semibold text-civic-950 transition-all hover:border-civic-200/80 hover:bg-civic-50/70"
                    >
                      <span className="leading-snug">{item.title}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-civic-600 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Os 7 Critérios Essenciais */}
      <section className="mt-12" aria-labelledby="titulo-essenciais">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="titulo-essenciais"
              className="text-lg font-extrabold tracking-tight text-civic-950 sm:text-xl"
            >
              Monitoramento dos 7 Critérios Essenciais (Selo Diamante)
            </h2>
            <p className="text-xs text-ink-muted">
              Atendimento integral obrigatório para certificação no Programa Nacional de
              Transparência Pública.
            </p>
          </div>
          <Badge variant={scorecard.essentialsCompliant === 7 ? "green" : "red"} dot>
            {scorecard.essentialsCompliant}/{scorecard.essentialsTotal} Conformes
          </Badge>
        </div>

        <DataTable caption="Situação dos 7 critérios essenciais da Cartilha PNTP 2026">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Código</TableHeaderCell>
              <TableHeaderCell>Critério PNTP 2026</TableHeaderCell>
              <TableHeaderCell>Setor Responsável</TableHeaderCell>
              <TableHeaderCell>Atualização Real</TableHeaderCell>
              <TableHeaderCell>Semáforo</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {essentialCriteria.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-mono font-bold">
                  <Link
                    href={`/transparencia/criterio/${c.code}`}
                    className="text-civic-900 hover:underline"
                  >
                    {c.code}
                  </Link>
                </TableCell>
                <TableCell className="font-medium">
                  <Link href={c.routeSlug} className="hover:text-civic-800 hover:underline">
                    {c.title}
                  </Link>
                </TableCell>
                <TableCell className="text-ink-muted">{c.ownerSector}</TableCell>
                <TableCell>{formatDateBR(c.lastRealUpdatedAt)}</TableCell>
                <TableCell>
                  <Badge variant={SEVERITY_BADGE[c.alertStatus]} dot>
                    {labelPtBr(c.alertStatus)}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      {/* Resumo Essenciais 3.1 e 4.1-4.3 */}
      <section className="mt-12" aria-labelledby="titulo-duodecimos">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="titulo-duodecimos"
            className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-civic-950"
          >
            <Landmark className="h-5 w-5 text-legislative-700" aria-hidden="true" />
            3.1 — Receitas / Duodécimos Recebidos
          </h2>
          <Link
            href="/transparencia/duodecimos"
            className="inline-flex items-center gap-1 text-xs font-bold text-civic-800 hover:underline"
          >
            Consultar série completa 2023–2026
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <DataTable caption="Série histórica recente de duodécimos recebidos">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Competência</TableHeaderCell>
              <TableHeaderCell>Previsão</TableHeaderCell>
              <TableHeaderCell>Repasse Recebido</TableHeaderCell>
              <TableHeaderCell>Data Efetiva</TableHeaderCell>
              <TableHeaderCell>Documento</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {duodecimos.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="font-semibold">
                  {String(d.month).padStart(2, "0")}/{d.year}
                </TableCell>
                <TableCell>{formatCurrencyBRL(d.expectedAmount)}</TableCell>
                <TableCell className="font-bold text-legislative-800">
                  {formatCurrencyBRL(d.receivedAmount)}
                </TableCell>
                <TableCell>{formatDateBR(d.receivedDate)}</TableCell>
                <TableCell className="font-mono text-xs">{d.transferDocument ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      <section className="mt-12" aria-labelledby="titulo-despesas">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="titulo-despesas"
            className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-civic-950"
          >
            <FileCheck2 className="h-5 w-5 text-civic-800" aria-hidden="true" />
            4.1 / 4.2 / 4.3 — Despesas e Vínculo à Licitação
          </h2>
          <Link
            href="/transparencia/despesas"
            className="inline-flex items-center gap-1 text-xs font-bold text-civic-800 hover:underline"
          >
            Ver todas as despesas e exportar
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <DataTable caption="Empenhos recentes com vínculo licitatório">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Empenho</TableHeaderCell>
              <TableHeaderCell>Credor</TableHeaderCell>
              <TableHeaderCell>Classificação (4.2)</TableHeaderCell>
              <TableHeaderCell>Licitação (4.3)</TableHeaderCell>
              <TableHeaderCell>Pago</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {expenses.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="font-mono font-bold text-civic-900">
                  {e.empenhoNumber}
                </TableCell>
                <TableCell className="font-medium">{e.creditorName}</TableCell>
                <TableCell className="text-xs text-ink-muted">{e.expenseElement}</TableCell>
                <TableCell>
                  {e.procurement ? (
                    <Link
                      href={`/transparencia/licitacoes?q=${encodeURIComponent(e.procurement.processNumber)}`}
                    >
                      <Badge variant="navy">{e.procurement.processNumber}</Badge>
                    </Link>
                  ) : (
                    <span className="text-xs text-ink-muted">Sem vínculo</span>
                  )}
                </TableCell>
                <TableCell className="font-bold">{formatCurrencyBRL(e.pagoAmount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="h-5 w-5 text-civic-800" aria-hidden="true" />
              11.5 — Relatório de Gestão Fiscal (RGF)
            </CardTitle>
            <CardDescription>Série histórica 2023–2026 (LRF Art. 54–55).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {rgfReports.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-line/80 bg-surface-muted/40 p-3.5 text-sm"
              >
                <div>
                  <p className="font-bold text-ink">{r.periodLabel}</p>
                  <p className="text-xs text-ink-muted tabular-nums">
                    Publicado em {formatDateBR(r.publishedAt)}
                  </p>
                </div>
                <Badge variant="green" className="tabular-nums">
                  {r.netCurrentRevenuePercent?.toString() ?? "—"}% RCL
                </Badge>
              </div>
            ))}
            <Link
              href="/transparencia/rgf"
              className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-civic-800 hover:underline"
            >
              Abrir consulta completa de RGF
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Canais Separados: e-SIC (12.1) &amp; Ouvidoria (14.1)
            </CardTitle>
            <CardDescription>
              Rotas, formulários e protocolos independentes ({contracts.length} contratos
              monitorados).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Link
              href="/transparencia/esic"
              className="group flex items-center justify-between gap-3 rounded-xl border border-civic-200/80 bg-civic-50/60 p-4 transition-all hover:border-civic-300 hover:bg-civic-50"
            >
              <div>
                <p className="font-bold text-civic-950">
                  e-SIC — Acesso à Informação (LAI — Dim. 12)
                </p>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {esicCount} pedido(s) registrado(s) • Protocolo ESIC-AAAA-NNNN
                </p>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-civic-700 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/transparencia/ouvidoria"
              className="group flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4 transition-all hover:border-emerald-300 hover:bg-emerald-50"
            >
              <div>
                <p className="font-bold text-legislative-800">Ouvidoria Legislativa (Dim. 14)</p>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {ombudsmanCount} manifestação(ões) registrada(s) • Protocolo OUV-AAAA-NNNN
                </p>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-legislative-700 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </CardContent>
        </Card>
      </div>

      <NonOccurrenceBox declarations={nonOccurrences} />
    </TransparencyShell>
  );
}

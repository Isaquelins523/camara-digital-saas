import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Landmark,
  MessageSquare,
  Scale,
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

  return (
    <TransparencyShell
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Portal da Transparência (PNTP 2026)" },
      ]}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="diamond">
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              {scorecard.sealLabel} — {scorecard.overallScorePercent.toFixed(1)}%
            </Badge>
            <Badge variant="green">Acesso Livre sem Login (Critério 1.1)</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Portal da Transparência — {chamber.name}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Exclusivo do Poder Legislativo Municipal (zero ruído do Executivo). Última atualização
            efetiva registrada:{" "}
            <strong className="text-ink">{formatDateBR(latestRealUpdate)}</strong>.
          </p>
        </div>

        <a
          href={chamber.radarUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-civic-700 bg-civic-50 px-4 py-2 text-sm font-bold text-civic-900 hover:bg-civic-100"
        >
          Radar da Transparência (Atricon — 2.9)
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>

      {/* Catálogo Completo das 26 Consultas Públicas */}
      <section className="mt-8" aria-labelledby="titulo-catalogo">
        <h2 id="titulo-catalogo" className="mb-4 text-lg font-bold text-civic-950">
          Consultas Públicas por Dimensão PNTP 2026 (26 Áreas Dedicadas)
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {groups.map((grp) => {
            const items = TRANSPARENCY_ROUTES.filter((r) => r.group === grp);
            return (
              <Card key={grp}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">{GROUP_LABELS[grp]}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 pt-3">
                  {items.map((item) => (
                    <Link
                      key={item.slug}
                      href={item.href}
                      className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold text-civic-900 hover:bg-civic-50"
                    >
                      <span>{item.title}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-civic-600" aria-hidden="true" />
                    </Link>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Os 7 Critérios Essenciais */}
      <section className="mt-10" aria-labelledby="titulo-essenciais">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="titulo-essenciais" className="text-lg font-bold text-civic-950">
            Monitoramento dos 7 Critérios Essenciais (Selo Diamante)
          </h2>
          <Badge variant={scorecard.essentialsCompliant === 7 ? "green" : "red"}>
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
                  <Link href={c.routeSlug} className="hover:underline">
                    {c.title}
                  </Link>
                </TableCell>
                <TableCell className="text-ink-muted">{c.ownerSector}</TableCell>
                <TableCell>{formatDateBR(c.lastRealUpdatedAt)}</TableCell>
                <TableCell>
                  <Badge variant={SEVERITY_BADGE[c.alertStatus]}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {labelPtBr(c.alertStatus)}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      {/* Resumo Essenciais 3.1 e 4.1-4.3 */}
      <section className="mt-10" aria-labelledby="titulo-duodecimos">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="titulo-duodecimos" className="flex items-center gap-2 text-lg font-bold text-civic-950">
            <Landmark className="h-5 w-5 text-legislative-700" aria-hidden="true" />
            3.1 — Receitas / Duodécimos Recebidos
          </h2>
          <Link href="/transparencia/duodecimos" className="text-xs font-bold text-civic-800 hover:underline">
            Consultar série completa 2023–2026 &rarr;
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

      <section className="mt-10" aria-labelledby="titulo-despesas">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="titulo-despesas" className="flex items-center gap-2 text-lg font-bold text-civic-950">
            <FileCheck2 className="h-5 w-5 text-civic-800" aria-hidden="true" />
            4.1 / 4.2 / 4.3 — Despesas e Vínculo à Licitação
          </h2>
          <Link href="/transparencia/despesas" className="text-xs font-bold text-civic-800 hover:underline">
            Ver todas as despesas e exportar &rarr;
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
                <TableCell className="font-mono font-bold text-civic-900">{e.empenhoNumber}</TableCell>
                <TableCell>{e.creditorName}</TableCell>
                <TableCell className="text-xs">{e.expenseElement}</TableCell>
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

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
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
                className="flex items-center justify-between rounded-lg border border-line/70 p-3 text-sm"
              >
                <div>
                  <p className="font-bold text-ink">{r.periodLabel}</p>
                  <p className="text-xs text-ink-muted">Publicado em {formatDateBR(r.publishedAt)}</p>
                </div>
                <Badge variant="green">{r.netCurrentRevenuePercent?.toString() ?? "—"}% RCL</Badge>
              </div>
            ))}
            <Link
              href="/transparencia/rgf"
              className="mt-2 inline-block text-xs font-bold text-civic-800 hover:underline"
            >
              Abrir consulta completa de RGF &rarr;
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
              Rotas, formulários e protocolos independentes ({contracts.length} contratos monitorados).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Link
              href="/transparencia/esic"
              className="block rounded-lg border border-civic-200 bg-civic-50/70 p-3 hover:bg-civic-100"
            >
              <p className="font-bold text-civic-950">e-SIC — Acesso à Informação (LAI — Dim. 12)</p>
              <p className="text-xs text-ink-muted">
                {esicCount} pedido(s) registrado(s) • Protocolo ESIC-AAAA-NNNN
              </p>
            </Link>
            <Link
              href="/transparencia/ouvidoria"
              className="block rounded-lg border border-legislative-100 bg-legislative-50/70 p-3 hover:bg-legislative-100"
            >
              <p className="font-bold text-legislative-800">Ouvidoria Legislativa (Dim. 14)</p>
              <p className="text-xs text-ink-muted">
                {ombudsmanCount} manifestação(ões) registrada(s) • Protocolo OUV-AAAA-NNNN
              </p>
            </Link>
          </CardContent>
        </Card>
      </div>

      <NonOccurrenceBox declarations={nonOccurrences} />
    </TransparencyShell>
  );
}

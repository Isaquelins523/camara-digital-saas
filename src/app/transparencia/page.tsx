import React from "react";
import {
  AlertTriangle,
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
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { AlertBanner } from "@/components/ui/AlertBanner";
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
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Portal indisponível</h1>
      </div>
    );
  }

  const chamberId = chamber.id;

  const [
    essentialCriteria,
    duodecimos,
    expenses,
    rgfReports,
    contracts,
    nonOccurrences,
    esicCount,
    ombudsmanCount,
  ] = await Promise.all([
    prisma.pntpCriterion.findMany({
      where: { chamberId, level: "ESSENTIAL" },
      orderBy: { code: "asc" },
    }),
    prisma.duodecimoRevenue.findMany({
      where: { chamberId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
      take: 8,
    }),
    prisma.expense.findMany({
      where: { chamberId },
      orderBy: [{ year: "desc" }, { empenhoDate: "desc" }],
      include: { procurement: { select: { processNumber: true, modality: true } } },
      take: 6,
    }),
    prisma.fiscalReport.findMany({
      where: { chamberId, type: "RGF" },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    prisma.contract.findMany({
      where: { chamberId },
      orderBy: { startDate: "desc" },
      take: 5,
    }),
    prisma.nonOccurrenceDeclaration.findMany({
      where: { chamberId, isActive: true },
      orderBy: { declaredAt: "desc" },
    }),
    prisma.esicRequest.count({ where: { chamberId } }),
    prisma.ombudsmanManifestation.count({ where: { chamberId } }),
  ]);

  const latestRealUpdate = essentialCriteria.reduce<Date | null>((acc, cur) => {
    if (!acc || cur.lastRealUpdatedAt > acc) return cur.lastRealUpdatedAt;
    return acc;
  }, null);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Portal da Transparência (PNTP 2026)" },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="diamond">
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              Cartilha PNTP 2026 — Exclusivo Poder Legislativo
            </Badge>
            <Badge variant="green">Acesso Livre sem Login (Critério 1.1)</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Portal da Transparência — {chamber.name}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Última atualização efetiva de conteúdo registrada no banco:{" "}
            <strong className="text-ink">{formatDateBR(latestRealUpdate)}</strong> (nunca data
            automática do acesso).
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

      {/* Os 7 Critérios Essenciais da Câmara */}
      <section className="mt-8" aria-labelledby="titulo-essenciais">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="titulo-essenciais" className="text-lg font-bold text-civic-950">
            Monitoramento dos 7 Critérios Essenciais (Selo Diamante)
          </h2>
          <Badge variant="green">
            {essentialCriteria.filter((c) => c.isCompliant).length}/{essentialCriteria.length}{" "}
            Conformes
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
                <TableCell className="font-mono font-bold text-civic-900">{c.code}</TableCell>
                <TableCell className="font-medium">{c.title}</TableCell>
                <TableCell className="text-ink-muted">{c.ownerSector}</TableCell>
                <TableCell>{formatDateBR(c.lastRealUpdatedAt)}</TableCell>
                <TableCell>
                  <Badge variant={SEVERITY_BADGE[c.alertStatus]}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {c.alertStatus}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      {/* Essencial 3.1: Duodécimos / Repasses Recebidos */}
      <section className="mt-10" aria-labelledby="titulo-duodecimos">
        <h2 id="titulo-duodecimos" className="mb-3 flex items-center gap-2 text-lg font-bold text-civic-950">
          <Landmark className="h-5 w-5 text-legislative-700" aria-hidden="true" />
          3.1 — Receitas / Duodécimos Recebidos (LOM Art. 90 — Repasse até dia 20)
        </h2>
        <DataTable caption="Série histórica de duodécimos recebidos pela Câmara Municipal">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Competência</TableHeaderCell>
              <TableHeaderCell>Previsão</TableHeaderCell>
              <TableHeaderCell>Repasse Recebido</TableHeaderCell>
              <TableHeaderCell>Data Prevista</TableHeaderCell>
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
                <TableCell>{formatDateBR(d.expectedDate)}</TableCell>
                <TableCell>{formatDateBR(d.receivedDate)}</TableCell>
                <TableCell className="font-mono text-xs">{d.transferDocument ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      {/* Essenciais 4.1, 4.2, 4.3: Despesas com Classificação e Vínculo à Licitação */}
      <section className="mt-10" aria-labelledby="titulo-despesas">
        <h2 id="titulo-despesas" className="mb-3 flex items-center gap-2 text-lg font-bold text-civic-950">
          <FileCheck2 className="h-5 w-5 text-civic-800" aria-hidden="true" />
          4.1 / 4.2 / 4.3 — Despesas, Classificação Orçamentária e Vínculo à Licitação
        </h2>
        <DataTable caption="Empenhos da Câmara Municipal com vínculo licitatório e ordem cronológica">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Empenho</TableHeaderCell>
              <TableHeaderCell>Credor</TableHeaderCell>
              <TableHeaderCell>Classificação (4.2)</TableHeaderCell>
              <TableHeaderCell>Licitação / Origem (4.3)</TableHeaderCell>
              <TableHeaderCell>Empenhado / Pago</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {expenses.map((e) => (
              <TableRow key={e.id}>
                <TableCell>
                  <p className="font-mono font-bold text-civic-900">{e.empenhoNumber}</p>
                  <p className="text-xs text-ink-muted">{formatDateBR(e.empenhoDate)}</p>
                </TableCell>
                <TableCell>
                  <p className="font-medium">{e.creditorName}</p>
                  <p className="text-xs text-ink-muted">{e.creditorDocumentMasked}</p>
                </TableCell>
                <TableCell className="text-xs">
                  <p>{e.budgetFunction} • {e.budgetSubfunction}</p>
                  <p className="text-ink-muted">{e.expenseElement}</p>
                </TableCell>
                <TableCell>
                  {e.procurement ? (
                    <Badge variant="navy">
                      {e.procurement.processNumber} ({e.procurement.modality})
                    </Badge>
                  ) : (
                    <span className="text-xs text-ink-muted">Sem vínculo</span>
                  )}
                </TableCell>
                <TableCell>
                  <p className="font-bold">{formatCurrencyBRL(e.pagoAmount)}</p>
                  <p className="text-xs text-ink-muted">Status: {e.status}</p>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </DataTable>
      </section>

      {/* Essencial 11.5 (RGF) + Fiscais de Contrato (9.3) */}
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="h-5 w-5 text-civic-800" aria-hidden="true" />
              11.5 — Relatório de Gestão Fiscal (RGF — Série 2023–2026)
            </CardTitle>
            <CardDescription>
              Demonstrativo de Despesa com Pessoal do Poder Legislativo (Limite LRF: 6% RCL).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {rgfReports.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-lg border border-line/70 p-3 text-sm"
              >
                <div>
                  <p className="font-bold text-ink">{r.periodLabel}</p>
                  <p className="text-xs text-ink-muted">
                    Publicado em {formatDateBR(r.publishedAt)}
                  </p>
                </div>
                <Badge variant="green">
                  {r.netCurrentRevenuePercent?.toString() ?? "—"}% da RCL
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              9.3 — Fiscais de Contrato Designados
            </CardTitle>
            <CardDescription>
              Lista dedicada de fiscais responsáveis pelo acompanhamento contratual.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {contracts.map((ct) => (
              <div
                key={ct.id}
                className="rounded-lg border border-line/70 p-3 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-civic-900">{ct.contractNumber}</span>
                  <Badge variant={ct.status === "ACTIVE" ? "green" : "slate"}>{ct.status}</Badge>
                </div>
                <p className="mt-1 font-medium text-ink">{ct.supplierName}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Fiscal: <strong className="text-ink">{ct.fiscalName}</strong> ({ct.fiscalRole} —{" "}
                  {ct.fiscalAppointmentAct})
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Declaração Formal de Não Ocorrência separada + Separação e-SIC vs Ouvidoria */}
      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <h2 className="text-base font-bold text-civic-950">
            Declarações Formais de Não Ocorrência (Componente Dedicado PNTP)
          </h2>
          {nonOccurrences.map((decl) => (
            <AlertBanner
              key={decl.id}
              variant="info"
              title={`Critério ${decl.criterionCode} • Competência ${decl.referencePeriod} (Declarado em ${formatDateBR(decl.declaredAt)})`}
            >
              {decl.justification}
            </AlertBanner>
          ))}
        </div>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Canais Estritamente Separados (Dim. 12 vs. Dim. 14)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg border border-civic-200 bg-civic-50/70 p-3">
              <p className="font-bold text-civic-950">e-SIC — Acesso à Informação (LAI — Dim. 12)</p>
              <p className="text-xs text-ink-muted">
                Pedidos formais de documentos e informações públicas ({esicCount} protocolo registrado).
              </p>
            </div>
            <div className="rounded-lg border border-legislative-100 bg-legislative-50/70 p-3">
              <p className="font-bold text-legislative-800">Ouvidoria Legislativa (Dim. 14)</p>
              <p className="text-xs text-ink-muted">
                Sugestões, elogios, reclamações e denúncias ({ombudsmanCount} manifestação registrada).
              </p>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Fluxos, tabelas e protocolos mantidos independentes conforme Cartilha PNTP 2026.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Lock, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { getCriterionAndDeclarations } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { SatisfactionSurveyClient } from "@/components/transparencia/SatisfactionSurveyClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function LgpdPage() {
  const chamber = await getCurrentChamber();
  if (!chamber) notFound();

  const [meta, surveys] = await Promise.all([
    getCriterionAndDeclarations(chamber.id, ["15.1", "13.1"]),
    prisma.satisfactionSurvey.findMany({
      where: { chamberId: chamber.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  const count = surveys.length;
  const avgRating = count ? (surveys.reduce((a, b) => a + b.rating, 0) / count).toFixed(2) : "—";
  const avgEase = count ? (surveys.reduce((a, b) => a + b.easeOfUse, 0) / count).toFixed(2) : "—";
  const avgQuality = count
    ? (surveys.reduce((a, b) => a + b.dataQuality, 0) / count).toFixed(2)
    : "—";

  const openDataCatalog = [
    { label: "Duodécimos (3.1)", dataset: "duodecimos" },
    { label: "Despesas & Licitação (4.1–4.3)", dataset: "despesas" },
    { label: "RGF (11.5)", dataset: "rgf" },
    { label: "Folha de Pessoal (6.1)", dataset: "pessoal" },
    { label: "Licitações (8.1)", dataset: "licitacoes" },
    { label: "Fiscais de Contrato (9.3)", dataset: "fiscais" },
    { label: "Ordem Cronológica (9.4)", dataset: "ordem-cronologica" },
    { label: "Vereadores (20.1)", dataset: "vereadores" },
    { label: "Projetos de Lei (20.3)", dataset: "projetos" },
    { label: "Patrimônio Público", dataset: "patrimonio" },
    { label: "Frota & Combustível", dataset: "frota" },
  ];

  return (
    <TransparencyShell
      currentSlug="lgpd"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "LGPD, Dados Abertos e Pesquisa (15.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["15.1", "13.1"]}
        title="15.1 — LGPD, Dados Abertos e Pesquisa de Satisfação"
        subtitle="Encarregado pelo Tratamento de Dados (DPO), Política de Privacidade, mascaramento de CPF e catálogo de Dados Abertos."
        lastRealUpdatedAt={meta.realUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Encarregado de Dados (DPO) &amp; Privacidade (Lei 13.709/2018)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg border border-line bg-surface-muted/50 p-3.5">
              <p className="text-xs text-ink-muted">Encarregado (DPO) Designado</p>
              <p className="font-bold text-civic-950">{chamber.dpoName}</p>
              <p className="text-xs text-ink-muted">
                E-mail: <strong>{chamber.dpoEmail}</strong>
                {chamber.dpoPhone ? ` • Tel.: ${chamber.dpoPhone}` : ""}
              </p>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              Política de Privacidade atualizada em{" "}
              <strong className="text-ink">{formatDateBR(chamber.privacyPolicyUpdatedAt)}</strong>.
              Todos os CPFs divulgados em folha de pagamento, diárias e pedidos e-SIC são
              automaticamente mascarados no padrão <code>***.XXX.XXX-**</code>, preservando a
              transparência pública sem exposição de dados sensíveis.
            </p>
            <Link
              href="/mapa-do-site"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-civic-800 hover:underline"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Acessar Mapa do Site &amp; Conformidade WCAG 2.1 AA (13.1)
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Download className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Catálogo de Dados Abertos (JSON / CSV / XLSX)
            </CardTitle>
            <CardDescription>
              Download direto sem login e em formatos abertos processáveis por máquina.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {openDataCatalog.map((item) => (
              <div
                key={item.dataset}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line/70 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-ink">{item.label}</span>
                <div className="flex gap-1.5">
                  {(["json", "csv", "xlsx"] as const).map((fmt) => (
                    <a
                      key={fmt}
                      href={`/api/transparencia/export?dataset=${item.dataset}&format=${fmt}`}
                      className="rounded border border-civic-200 bg-civic-50 px-2 py-0.5 font-bold uppercase text-civic-900 hover:bg-civic-100"
                    >
                      {fmt}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">Pesquisa de Satisfação dos Usuários (15.1)</CardTitle>
            <CardDescription>
              Avalie a usabilidade e qualidade das informações deste Portal da Transparência.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SatisfactionSurveyClient />
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Resultados Consolidados ({count} avaliações)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-surface-muted/70 p-3">
                <p className="text-lg font-extrabold text-civic-950">{avgRating}</p>
                <p className="text-[11px] text-ink-muted">Satisfação</p>
              </div>
              <div className="rounded-lg bg-surface-muted/70 p-3">
                <p className="text-lg font-extrabold text-civic-950">{avgEase}</p>
                <p className="text-[11px] text-ink-muted">Facilidade</p>
              </div>
              <div className="rounded-lg bg-surface-muted/70 p-3">
                <p className="text-lg font-extrabold text-civic-950">{avgQuality}</p>
                <p className="text-[11px] text-ink-muted">Qualidade</p>
              </div>
            </div>

            <div className="space-y-2">
              {surveys
                .filter((s) => Boolean(s.comment))
                .slice(0, 4)
                .map((s) => (
                  <div key={s.id} className="rounded border border-line/70 p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <Badge variant="green">Nota {s.rating}/5</Badge>
                      <span className="text-ink-muted">{formatDateBR(s.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-ink">{s.comment}</p>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </TransparencyShell>
  );
}

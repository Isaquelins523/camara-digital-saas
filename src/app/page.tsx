import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Car,
  CheckCircle2,
  ClipboardList,
  FileSearch,
  FileText,
  Gavel,
  Landmark,
  MessageSquare,
  Package,
  Scale,
  Search,
  ShieldCheck,
  Tv,
  Users,
  Vote,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatDateBR, formatSessionDayOfWeek } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";

export const dynamic = "force-dynamic";

const CITIZEN_QUICK_SERVICES = [
  {
    href: "/transparencia/despesas",
    title: "Despesas e Pagamentos",
    desc: "Empenhos, liquidações e ordens de pagamento com vínculo às licitações.",
    badge: "Essencial 4.1",
    icon: Landmark,
    accent: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  },
  {
    href: "/transparencia/licitacoes",
    title: "Licitações e Contratos",
    desc: "Editais, dispensas, contratos vigentes e fiscais designados.",
    badge: "Dimensão 8–9",
    icon: Scale,
    accent: "bg-civic-50 text-civic-800 ring-civic-200/80",
  },
  {
    href: "/transparencia/vereadores",
    title: "Vereadores",
    desc: "Parlamentares em exercício, partidos, biografias e comissões.",
    badge: "Dimensão 20.1",
    icon: Users,
    accent: "bg-sky-50 text-sky-700 ring-sky-200/80",
  },
  {
    href: "/transparencia/projetos",
    title: "Projetos de Lei",
    desc: "Tramitação completa, pareceres das comissões e textos integrais.",
    badge: "Dimensão 20.3",
    icon: FileText,
    accent: "bg-amber-50 text-amber-700 ring-amber-200/80",
  },
  {
    href: "/transparencia/votacoes",
    title: "Atas e Votações",
    desc: "Registro nominal de votos em plenário e atas oficiais das sessões.",
    badge: "Dimensão 20.6–7",
    icon: Vote,
    accent: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  },
  {
    href: "/transparencia/esic",
    title: "Pedido de Informação (e-SIC)",
    desc: "Solicite informações públicas com protocolo e acompanhamento de prazo.",
    badge: "LAI • Dim. 12",
    icon: FileSearch,
    accent: "bg-sky-50 text-sky-700 ring-sky-200/80",
  },
  {
    href: "/transparencia/ouvidoria",
    title: "Ouvidoria Legislativa",
    desc: "Registre sugestões, elogios, reclamações ou denúncias sigilosas.",
    badge: "Dimensão 14",
    icon: MessageSquare,
    accent: "bg-amber-50 text-amber-700 ring-amber-200/80",
  },
  {
    href: "/painel-tv",
    title: "Plenário ao Vivo",
    desc: "Acompanhe quórum, tribuna, pauta do dia e votação nominal em tempo real.",
    badge: "Tempo Real",
    icon: Tv,
    accent: "bg-civic-50 text-civic-800 ring-civic-200/80",
  },
];

export default async function HomePage() {
  const chamber = await getCurrentChamber();

  if (!chamber) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-civic-950">
          Câmara Municipal não encontrada ou inativa
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          O endereço ou identificador de Câmara solicitado não corresponde a uma Câmara ativa na
          plataforma. Verifique o subdomínio ou contate o suporte técnico.
        </p>
      </div>
    );
  }

  const chamberId = chamber.id;

  const [
    councilorsCount,
    committees,
    propositionsCount,
    contractsCount,
    assetsCount,
    vehiclesCount,
    essentialCriteria,
    recentPropositions,
  ] = await Promise.all([
    prisma.councilorProfile.count({ where: { chamberId, isActive: true } }),
    prisma.committee.findMany({
      where: { chamberId, type: "PERMANENT", isActive: true },
      orderBy: { orderIndex: "asc" },
      include: { _count: { select: { members: true } } },
    }),
    prisma.proposition.count({ where: { chamberId } }),
    prisma.contract.count({ where: { chamberId } }),
    prisma.asset.count({ where: { chamberId, isPublic: true } }),
    prisma.vehicle.count({ where: { chamberId, isPublic: true } }),
    prisma.pntpCriterion.findMany({
      where: { chamberId, level: "ESSENTIAL" },
      orderBy: { code: "asc" },
    }),
    prisma.proposition.findMany({
      where: { chamberId },
      orderBy: { protocolledAt: "desc" },
      take: 4,
      select: {
        id: true,
        protocolNumber: true,
        type: true,
        number: true,
        year: true,
        summary: true,
        status: true,
        protocolledAt: true,
      },
    }),
  ]);

  const essentialsCompliant = essentialCriteria.filter((c) => c.isCompliant).length;

  return (
    <div>
      {/* Hero Institucional GovTech 2026 com Busca Global Integrada */}
      <section className="bg-civic-hero relative overflow-hidden border-b border-civic-800/60 text-white">
        <div
          className="bg-civic-grid pointer-events-none absolute inset-0 opacity-70"
          aria-hidden="true"
        />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-16">
          <div className="space-y-6 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-100 backdrop-blur-sm">
                <Award className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                PNTP 2026 — Selo Diamante
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-100 backdrop-blur-sm tabular-nums">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                {essentialsCompliant}/{essentialCriteria.length} Critérios Essenciais Ativos
              </span>
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.12]">
                {chamber.name}
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-200/95 sm:text-lg">
                Acompanhe as sessões plenárias ao vivo, consulte projetos de lei, votações
                nominais, contratos e despesas públicas em dados abertos e atualizados em tempo
                real.
              </p>
            </div>

            {/* Busca Global Integrada direto no Hero */}
            <form
              action="/transparencia/busca"
              method="GET"
              role="search"
              aria-label="Pesquisar no Portal da Transparência e Legislativo"
              className="max-w-2xl"
            >
              <label htmlFor="hero-global-search" className="sr-only">
                Pesquisar leis, despesas, vereadores ou licitações
              </label>
              <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-white/10 p-2 backdrop-blur-md sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300"
                    aria-hidden="true"
                  />
                  <input
                    id="hero-global-search"
                    type="search"
                    name="q"
                    placeholder="Buscar leis, despesas, vereadores, contratos ou atas..."
                    className="min-h-[46px] w-full rounded-xl border border-white/10 bg-white/95 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-legislative-600 px-5 py-2.5 text-sm font-bold text-white shadow-glow-emerald transition-all hover:bg-legislative-500 active:scale-[0.98]"
                >
                  Pesquisar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/transparencia"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-civic-950 shadow-elevated transition-all hover:bg-slate-100 active:scale-[0.98]"
              >
                <ShieldCheck className="h-5 w-5 text-legislative-700" aria-hidden="true" />
                Portal da Transparência
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/painel-tv"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/20 active:scale-[0.98]"
              >
                <Tv className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Plenário ao Vivo
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
              >
                Acesso Interno
              </Link>
            </div>
          </div>

          {/* 4 Cards KPI com Glassmorphism */}
          <div className="grid grid-cols-2 gap-3.5 lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
                {councilorsCount}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-200">Vereadores em Exercício</p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-200">
                <Gavel className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
                {committees.length}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-200">Comissões Permanentes</p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/20 text-amber-200">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
                {propositionsCount}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-200">Matérias Legislativas</p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-5 backdrop-blur-md">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400/20 text-sky-200">
                <Package className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-white tabular-nums">
                {assetsCount}{" "}
                <span className="text-lg font-semibold text-slate-300">/ {vehiclesCount}</span>
              </p>
              <p className="mt-1 text-xs font-medium text-slate-200">Bens / Veículos Oficiais</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6 lg:px-8">
        {/* Serviços Rápidos ao Cidadão (Grid Bento) */}
        <section aria-labelledby="sec-servicos-cidadao">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <Badge variant="green" dot>
                Acesso Direto sem Login
              </Badge>
              <h2
                id="sec-servicos-cidadao"
                className="mt-2 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl"
              >
                Serviços Rápidos ao Cidadão
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Consulte informações públicas, acompanhe votações e participe do Poder Legislativo.
              </p>
            </div>
            <Link
              href="/transparencia"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-sm font-semibold text-civic-900 shadow-sm transition-colors hover:bg-civic-50"
            >
              Ver todas as 26 consultas
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CITIZEN_QUICK_SERVICES.map((svc) => {
              const Icon = svc.icon;
              return (
                <Link
                  key={svc.href}
                  href={svc.href}
                  className="group flex flex-col justify-between rounded-2xl border border-line bg-surface-elevated p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-civic-300 hover:shadow-elevated"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${svc.accent}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                        {svc.badge}
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-bold tracking-tight text-civic-950 group-hover:text-civic-700">
                      {svc.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{svc.desc}</p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-civic-800 group-hover:text-legislative-700">
                    Acessar consulta
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 4 Pilares Institucionais */}
        <section aria-labelledby="sec-pilares">
          <div className="mb-6">
            <h2
              id="sec-pilares"
              className="text-xl font-extrabold tracking-tight text-civic-950 sm:text-2xl"
            >
              Governança Legislativa Digital
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Modernização administrativa, controle social e integridade em todas as etapas do
              trabalho parlamentar.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            <Card className="hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-civic-50 text-civic-800 ring-1 ring-civic-200/70">
                  <Gavel className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Processo Legislativo 100% Digital</CardTitle>
                <CardDescription>
                  Protocolo eletrônico, pareceres das Comissões Permanentes, pautas e atas oficiais
                  com histórico completo.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2 text-xs font-medium text-ink-muted tabular-nums">
                {propositionsCount} matérias registradas com tramitação auditável.
              </CardContent>
            </Card>

            <Card className="hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/70">
                  <Tv className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Plenário Digital ao Vivo</CardTitle>
                <CardDescription>
                  Registro seguro de presença, cronômetro oficial da tribuna e placar nominal em
                  tempo real para o cidadão.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2 text-xs font-medium text-ink-muted">
                Sessões ordinárias às{" "}
                {formatSessionDayOfWeek(chamber.regimentConfig?.sessionDayOfWeek)},{" "}
                {chamber.regimentConfig?.sessionStartTime ?? "19:00"}.
              </CardContent>
            </Card>

            <Card className="hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/70">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Transparência em Tempo Real</CardTitle>
                <CardDescription>
                  Publicação automática das atas, votações e atividades parlamentares em dados
                  abertos (CSV, XLSX, JSON e PDF).
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2 text-xs font-medium text-ink-muted tabular-nums">
                {contractsCount} contratos com fiscais designados • Série histórica 2023–2026.
              </CardContent>
            </Card>

            <Card className="hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                  <Car className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Gestão de Patrimônio e Frota</CardTitle>
                <CardDescription>
                  Inventário público de bens permanentes identificados por QR Code e acompanhamento
                  dos veículos oficiais.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2 text-xs font-medium text-ink-muted tabular-nums">
                {assetsCount} bens públicos e {vehiclesCount} veículos integrados à Transparência.
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Comissões Permanentes + Tramitação Legislativa Recente */}
        <section className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Comissões Permanentes</CardTitle>
                <CardDescription>
                  Análise técnica e pareceres obrigatórios conforme o Regimento Interno.
                </CardDescription>
              </div>
              <Link
                href="/transparencia/comissoes"
                className="shrink-0 text-xs font-bold text-civic-800 hover:underline"
              >
                Ver pautas
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {committees.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-line/80 bg-surface-muted/40 p-3.5 transition-colors hover:bg-surface-muted/80"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="navy">{c.code}</Badge>
                      {c.isMandatoryFirst && (
                        <Badge variant="green" dot>
                          1ª Obrigatória
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm font-semibold leading-snug text-ink">{c.name}</p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-surface-elevated px-2.5 py-1 text-xs font-semibold text-ink-muted ring-1 ring-line tabular-nums">
                    {c._count.members} membros
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-civic-800" aria-hidden="true" />
                  Tramitação Legislativa Recente
                </CardTitle>
                <CardDescription>
                  Matérias protocoladas na {chamber.name} com acompanhamento aberto ao cidadão.
                </CardDescription>
              </div>
              <Link
                href="/transparencia/projetos"
                className="shrink-0 text-xs font-bold text-civic-800 hover:underline"
              >
                Consultar todas
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {recentPropositions.map((p) => (
                <div
                  key={p.id}
                  className="relative rounded-xl border border-line/80 bg-surface-elevated p-4 pl-5 transition-colors hover:border-civic-200 hover:bg-civic-50/20"
                >
                  <span
                    className={`absolute bottom-3 left-0 top-3 w-1 rounded-r-full ${
                      p.status === "SANCTIONED" ? "bg-emerald-600" : "bg-civic-700"
                    }`}
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="navy">
                        {labelPtBr(p.type)} nº {String(p.number).padStart(3, "0")}/{p.year}
                      </Badge>
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        {p.protocolNumber}
                      </span>
                    </div>
                    <Badge variant={p.status === "SANCTIONED" ? "green" : "yellow"} dot>
                      {labelPtBr(p.status)}
                    </Badge>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-ink">{p.summary}</p>
                  <p className="mt-2 text-xs font-medium text-ink-muted tabular-nums">
                    Protocolado em {formatDateBR(p.protocolledAt)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}

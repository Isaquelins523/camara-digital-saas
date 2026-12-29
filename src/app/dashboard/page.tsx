import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  Car,
  CheckCircle2,
  ClipboardList,
  Gavel,
  Newspaper,
  Package,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Tv,
} from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessPath, ROLE_PERMISSIONS, getRoleLabel, hasPermission } from "@/lib/rbac";
import { formatDateTimeBR, formatSessionDayOfWeek } from "@/lib/format";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [session, params] = await Promise.all([requireAuth(), searchParams]);
  const chamberId = session.chamberId;
  const canViewAudit = hasPermission(session.role, "audit:view");

  const [
    chamber,
    openAlertsCount,
    fuelAlertsCount,
    propositionsInCommittee,
    scheduledSessions,
    assetsCount,
    recentAudits,
  ] = await Promise.all([
    prisma.chamber.findUnique({
      where: { id: chamberId },
      include: { regimentConfig: true },
    }),
    prisma.pntpAlertNotification.count({
      where: { chamberId, resolvedAt: null },
    }),
    prisma.fuelAlert.count({
      where: { chamberId, resolved: false },
    }),
    prisma.proposition.count({
      where: { chamberId, status: "IN_COMMITTEES" },
    }),
    prisma.legislativeSession.count({
      where: { chamberId, status: "SCHEDULED" },
    }),
    prisma.asset.count({ where: { chamberId } }),
    canViewAudit
      ? prisma.auditLog.findMany({
          where: { chamberId },
          orderBy: { createdAt: "desc" },
          take: 5,
        })
      : Promise.resolve([]),
  ]);

  const permissions = ROLE_PERMISSIONS[session.role];
  const cfg = chamber?.regimentConfig;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Início", href: "/" }, { label: "Painel Interno" }]} />

      {params.error === "forbidden" && (
        <AlertBanner variant="warning" title="Permissão insuficiente" className="mb-6">
          O seu perfil ({getRoleLabel(session.role)}) não possui permissão para acessar a área
          solicitada.
        </AlertBanner>
      )}

      {/* Cabeçalho do Painel */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy" dot>
              {getRoleLabel(session.role)}
            </Badge>
            <Badge variant="green" dot>
              Ambiente Ativo: {chamber?.municipality ?? session.chamberSlug}
            </Badge>
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
            Olá, {session.name}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {chamber?.name} • Controle de acesso por perfil e trilha de auditoria imutável.
          </p>
        </div>

        <Link
          href="/transparencia"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-legislative-700 px-4 py-2 text-sm font-bold text-white shadow-sm transition-all hover:bg-legislative-800 hover:shadow-glow-emerald active:scale-[0.98]"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Abrir Portal da Transparência
        </Link>
      </div>

      {/* KPIs Operacionais Unificados */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Nas Comissões
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                {propositionsInCommittee}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/80">
              <Gavel className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Sessões Agendadas
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-legislative-800 tabular-nums">
                {scheduledSessions}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/80">
              <Tv className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Alertas PNTP / Prazos
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-amber-700 tabular-nums">
                {openAlertsCount}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
              <Bell className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Alertas Frota / Bens
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                <span className={fuelAlertsCount > 0 ? "text-red-700" : "text-emerald-700"}>
                  {fuelAlertsCount}
                </span>{" "}
                <span className="text-lg font-semibold text-ink-muted">/ {assetsCount}</span>
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Módulos da Plataforma — Acesso por Perfil */}
      <section className="mt-10" aria-labelledby="modules-heading">
        <div className="mb-4">
          <h2
            id="modules-heading"
            className="text-lg font-extrabold tracking-tight text-civic-950 sm:text-xl"
          >
            Módulos Disponíveis para seu Perfil
          </h2>
          <p className="text-xs text-ink-muted">
            Acesse as ferramentas operacionais integradas diretamente ao Portal da Transparência.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {canAccessPath(session.role, "/dashboard/legislativo") && (
            <Card className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-civic-50 text-civic-800 ring-1 ring-civic-200/70">
                  <Gavel className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">1. Processo Legislativo</CardTitle>
                <CardDescription className="text-xs">
                  Protocolo 48h, Despacho, Comissões, Trava Regimental, Emendas e Ata.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-3">
                <Link
                  href="/dashboard/legislativo"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-civic-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-civic-800"
                >
                  Acessar Legislativo
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {(canAccessPath(session.role, "/vereador") ||
            canAccessPath(session.role, "/mesa")) && (
            <Card className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/70">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">2. Plenário ao Vivo</CardTitle>
                <CardDescription className="text-xs">
                  App do Vereador, Controle da Mesa Diretora e Painel Eletrônico em tempo real.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-3">
                {canAccessPath(session.role, "/vereador") && (
                  <Link
                    href="/vereador"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-legislative-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-legislative-800"
                  >
                    App do Vereador
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                {canAccessPath(session.role, "/mesa") && (
                  <Link
                    href="/mesa"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-muted"
                  >
                    Painel da Mesa Diretora
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                <Link
                  href="/painel-tv"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface-muted/70 px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-slate-200/80"
                >
                  Abrir Painel TV
                  <Tv className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {!canAccessPath(session.role, "/vereador") &&
            !canAccessPath(session.role, "/mesa") && (
              <Card className="flex flex-col justify-between hover:shadow-elevated">
                <CardHeader className="border-b-0 pb-2">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/70">
                    <Tv className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">2. Painel TV do Plenário</CardTitle>
                  <CardDescription className="text-xs">
                    Transmissão de quórum, votações nominais e cronômetro oficial da tribuna.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <Link
                    href="/painel-tv"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface-muted px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-slate-200"
                  >
                    Abrir Painel TV
                    <Tv className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            )}

          {canAccessPath(session.role, "/dashboard/pntp") && (
            <Card className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/70">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">3. Transparência &amp; PNTP</CardTitle>
                <CardDescription className="text-xs">
                  Selo Diamante 2026, Semáforo de Prazos, Importação e e-SIC/Ouvidoria.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-3">
                <Link
                  href="/dashboard/pntp"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-sky-800"
                >
                  Painel PNTP &amp; Alertas
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/transparencia"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  Portal Público
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {(canAccessPath(session.role, "/dashboard/patrimonio") ||
            canAccessPath(session.role, "/dashboard/combustivel")) && (
            <Card className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                  <Package className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">4. Patrimônio &amp; Frota</CardTitle>
                <CardDescription className="text-xs">
                  Etiquetas QR Code, TRB, Depreciação MCASP, Hodômetro e Alertas km/L.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-3">
                {canAccessPath(session.role, "/dashboard/patrimonio") && (
                  <Link
                    href="/dashboard/patrimonio"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-amber-800"
                  >
                    Controle de Patrimônio
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                {canAccessPath(session.role, "/dashboard/combustivel") && (
                  <Link
                    href="/dashboard/combustivel"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-muted"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Car className="h-4 w-4 text-amber-700" aria-hidden="true" />
                      Frota &amp; Combustível
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
              </CardContent>
            </Card>
          )}

          {!canAccessPath(session.role, "/dashboard/patrimonio") &&
            !canAccessPath(session.role, "/dashboard/combustivel") && (
              <Card className="flex flex-col justify-between hover:shadow-elevated">
                <CardHeader className="border-b-0 pb-2">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/70">
                    <ClipboardList className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">Portal da Transparência</CardTitle>
                  <CardDescription className="text-xs">
                    Consulta pública sem login dos dados legislativos e financeiros.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <Link
                    href="/transparencia"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-line bg-surface-elevated px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-muted"
                  >
                    Acessar Portal Público
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            )}

          {canAccessPath(session.role, "/dashboard/noticias") && (
            <Card className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-civic-50 text-civic-800 ring-1 ring-civic-200/70">
                  <Newspaper className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Notícias &amp; Comunicados</CardTitle>
                <CardDescription className="text-xs">
                  Publicação de avisos oficiais, audiências públicas e comunicados com capa.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-3">
                <Link
                  href="/dashboard/noticias"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-civic-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-civic-800"
                >
                  Gerenciar Notícias
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {canAccessPath(session.role, "/dashboard/configuracoes") && (
            <Card className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader className="border-b-0 pb-2">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-civic-50 text-civic-800 ring-1 ring-civic-200/70">
                  <Settings className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">5. Configurações &amp; Equipe</CardTitle>
                <CardDescription className="text-xs">
                  Dados institucionais, LGPD, Regimento, GPS do Plenário, Usuários e Vereadores.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-3">
                <Link
                  href="/dashboard/configuracoes"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-civic-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-civic-800"
                >
                  Abrir Configurações
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {session.role === "SUPER_ADMIN" &&
            canAccessPath(session.role, "/dashboard/admin/camaras") && (
              <Card className="flex flex-col justify-between border-civic-200 hover:shadow-elevated">
                <CardHeader className="border-b-0 pb-2">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-800 ring-1 ring-sky-200/70">
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">6. Gestão SaaS — Câmaras</CardTitle>
                  <CardDescription className="text-xs">
                    Onboarding em 1 clique de novas Câmaras, status de assinatura, DNS e Caddy VPS.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <Link
                    href="/dashboard/admin/camaras"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-sky-800"
                  >
                    Gerenciar Câmaras SaaS
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            )}

          {session.role === "SUPER_ADMIN" &&
            canAccessPath(session.role, "/dashboard/admin/observabilidade") && (
              <Card className="flex flex-col justify-between border-civic-200 hover:shadow-elevated">
                <CardHeader className="border-b-0 pb-2">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/70">
                    <Activity className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">7. Saúde &amp; Observabilidade</CardTitle>
                  <CardDescription className="text-xs">
                    PostgreSQL, memória Node.js, uploads, último backup VPS, incidentes e auditoria.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <Link
                    href="/dashboard/admin/observabilidade"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-legislative-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-legislative-800"
                  >
                    Abrir Observabilidade
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            )}
        </div>
      </section>

      {/* Parâmetros Regimentais + Permissões do Perfil */}
      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="text-base">Parâmetros Regimentais Vigentes</CardTitle>
            <CardDescription>
              Regras regimentais configuradas para a {chamber?.name}.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-line/70 bg-surface-muted/50 p-3.5">
              <p className="text-ink-muted">Composição</p>
              <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                {cfg?.councilorsCount ?? 9} Vereadores
              </p>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface-muted/50 p-3.5">
              <p className="text-ink-muted">Sessão Ordinária</p>
              <p className="mt-0.5 text-sm font-bold capitalize text-ink tabular-nums">
                {formatSessionDayOfWeek(cfg?.sessionDayOfWeek)} às {cfg?.sessionStartTime ?? "19:00"}
              </p>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface-muted/50 p-3.5">
              <p className="text-ink-muted">Prazos das Comissões</p>
              <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                {cfg?.committeeDeadlineOrdinaryDays ?? 10}d / {cfg?.committeeDeadlineUrgencyDays ?? 5}d /{" "}
                {cfg?.committeeDeadlineSpecialDays ?? 20}d
              </p>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface-muted/50 p-3.5">
              <p className="text-ink-muted">Presença Antifraude</p>
              <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">
                Raio {cfg?.plenaryRadiusMeters ?? 150}m • QR {cfg?.qrRotationSeconds ?? 60}s
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Permissões do Perfil ({permissions.length})
            </CardTitle>
            <CardDescription>
              Perfil autenticado: <strong>{getRoleLabel(session.role)}</strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {permissions.map((perm) => (
              <Badge key={perm} variant="slate" className="font-mono text-[11px]">
                <CheckCircle2 className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                {perm}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Últimos registros da Trilha de Auditoria Imutável (restrito a perfis com audit:view) */}
      {canViewAudit && (
        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="text-base">Trilha de Auditoria Imutável (Últimos Eventos)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {recentAudits.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface-muted/30 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="navy" className="font-mono text-[10px]">
                    {log.action}
                  </Badge>
                  <span className="font-medium text-ink">
                    {log.entityType} ({log.entityId.slice(0, 12)}…)
                  </span>
                </div>
                <span className="text-ink-muted tabular-nums">
                  IP: {log.ipAddress ?? "—"} • {formatDateTimeBR(log.createdAt)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

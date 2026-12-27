import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Car,
  CheckCircle2,
  ClipboardList,
  Gavel,
  Package,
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
          O seu perfil ({getRoleLabel(session.role)}) não possui permissão RBAC para acessar a rota
          solicitada.
        </AlertBanner>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy">{getRoleLabel(session.role)}</Badge>
            <Badge variant="green">Tenant Isolado: {session.chamberSlug}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Olá, {session.name}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {chamber?.name} • Controle de acesso RBAC ativo com trilha de auditoria imutável.
          </p>
        </div>

        <Link
          href="/transparencia"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-legislative-700 px-4 py-2 text-sm font-bold text-white hover:bg-legislative-800"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Abrir Portal da Transparência
        </Link>
      </div>

      {/* KPIs Operacionais */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs font-semibold uppercase text-ink-muted">Nas Comissões</p>
              <p className="mt-1 text-2xl font-extrabold text-civic-950">{propositionsInCommittee}</p>
            </div>
            <Gavel className="h-7 w-7 text-civic-700" aria-hidden="true" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs font-semibold uppercase text-ink-muted">Sessões Agendadas</p>
              <p className="mt-1 text-2xl font-extrabold text-legislative-800">{scheduledSessions}</p>
            </div>
            <Tv className="h-7 w-7 text-legislative-700" aria-hidden="true" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs font-semibold uppercase text-ink-muted">Alertas PNTP / Prazos</p>
              <p className="mt-1 text-2xl font-extrabold text-amber-700">{openAlertsCount}</p>
            </div>
            <Bell className="h-7 w-7 text-amber-600" aria-hidden="true" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs font-semibold uppercase text-ink-muted">Anomalias Frota / Bens</p>
              <p className="mt-1 text-2xl font-extrabold text-red-700">
                {fuelAlertsCount} / {assetsCount}
              </p>
            </div>
            <AlertTriangle className="h-7 w-7 text-red-600" aria-hidden="true" />
          </CardContent>
        </Card>
      </div>

      {/* Parâmetros Regimentais + Permissões RBAC */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="text-base">
              Parâmetros Regimentais Ativos (Banco Multi-Câmara)
            </CardTitle>
            <CardDescription>
              Configurados em <code>ChamberRegimentConfig</code> — zero valores fixos no código.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-surface-muted/70 p-3">
              <p className="text-ink-muted">Composição</p>
              <p className="font-bold text-ink">{cfg?.councilorsCount ?? 9} Vereadores</p>
            </div>
            <div className="rounded-lg bg-surface-muted/70 p-3">
              <p className="text-ink-muted">Sessão Ordinária</p>
              <p className="font-bold text-ink capitalize">
                {formatSessionDayOfWeek(cfg?.sessionDayOfWeek)} às {cfg?.sessionStartTime ?? "19:00"} ({cfg?.sessionMaxDurationMinutes ?? 180}m)
              </p>
            </div>
            <div className="rounded-lg bg-surface-muted/70 p-3">
              <p className="text-ink-muted">Prazos Comissões</p>
              <p className="font-bold text-ink">
                {cfg?.committeeDeadlineOrdinaryDays ?? 10}d Ord. / {cfg?.committeeDeadlineUrgencyDays ?? 5}d Urg. / {cfg?.committeeDeadlineSpecialDays ?? 20}d Esp.
              </p>
            </div>
            <div className="rounded-lg bg-surface-muted/70 p-3">
              <p className="text-ink-muted">Antifraude Plenário</p>
              <p className="font-bold text-ink">
                Raio {cfg?.plenaryRadiusMeters ?? 150}m • QR {cfg?.qrRotationSeconds ?? 60}s
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Permissões RBAC Concedidas ({permissions.length})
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

      {/* Módulos da Arquitetura — Navegação por Perfil RBAC */}
      <section className="mt-8" aria-labelledby="modules-heading">
        <h2 id="modules-heading" className="mb-3 text-lg font-bold text-civic-950">
          Módulos do Ecossistema
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {canAccessPath(session.role, "/dashboard/legislativo") && (
            <Card className="flex flex-col justify-between">
              <CardHeader>
                <Gavel className="mb-1 h-5 w-5 text-civic-800" aria-hidden="true" />
                <CardTitle className="text-sm">1. Processo Legislativo</CardTitle>
                <CardDescription className="text-xs">
                  Protocolo 48h, Despacho, Comissões, Trava Regimental, Emendas e Ata.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-3">
                <Link
                  href="/dashboard/legislativo"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg bg-civic-900 px-3 py-2 text-xs font-bold text-white hover:bg-civic-800"
                >
                  Acessar Legislativo
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {(canAccessPath(session.role, "/vereador") ||
            canAccessPath(session.role, "/mesa")) && (
            <Card className="flex flex-col justify-between">
              <CardHeader>
                <Smartphone className="mb-1 h-5 w-5 text-legislative-700" aria-hidden="true" />
                <CardTitle className="text-sm">2. Plenário ao Vivo</CardTitle>
                <CardDescription className="text-xs">
                  App PWA Vereador, Mesa Diretora e Painel TV em tempo real.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-3">
                {canAccessPath(session.role, "/vereador") && (
                  <Link
                    href="/vereador"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg bg-legislative-700 px-3 py-2 text-xs font-bold text-white hover:bg-legislative-800"
                  >
                    App do Vereador (PWA)
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                {canAccessPath(session.role, "/mesa") && (
                  <Link
                    href="/mesa"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line bg-surface-elevated px-3 py-2 text-xs font-bold text-ink hover:bg-surface-muted"
                  >
                    Painel da Mesa Diretora
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                <Link
                  href="/painel-tv"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-200"
                >
                  Abrir Painel TV
                  <Tv className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {!canAccessPath(session.role, "/vereador") &&
            !canAccessPath(session.role, "/mesa") && (
              <Card className="flex flex-col justify-between">
                <CardHeader>
                  <Tv className="mb-1 h-5 w-5 text-legislative-700" aria-hidden="true" />
                  <CardTitle className="text-sm">2. Painel TV do Plenário</CardTitle>
                  <CardDescription className="text-xs">
                    Transmissão de quórum, votações nominais e cronômetro da tribuna.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <Link
                    href="/painel-tv"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs font-bold text-ink hover:bg-slate-200"
                  >
                    Abrir Painel TV
                    <Tv className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            )}

          {canAccessPath(session.role, "/dashboard/pntp") && (
            <Card className="flex flex-col justify-between">
              <CardHeader>
                <ShieldCheck className="mb-1 h-5 w-5 text-sky-700" aria-hidden="true" />
                <CardTitle className="text-sm">3. Transparência &amp; Alertas PNTP</CardTitle>
                <CardDescription className="text-xs">
                  Motor PNTP 2026 Selo Diamante, Semáforo de Prazos e e-SIC/Ouvidoria.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-3">
                <Link
                  href="/dashboard/pntp"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg bg-sky-800 px-3 py-2 text-xs font-bold text-white hover:bg-sky-900"
                >
                  Painel PNTP &amp; Alertas
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/transparencia"
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  Portal Público (/transparencia)
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          )}

          {(canAccessPath(session.role, "/dashboard/patrimonio") ||
            canAccessPath(session.role, "/dashboard/combustivel")) && (
            <Card className="flex flex-col justify-between">
              <CardHeader>
                <div className="mb-1 flex items-center gap-1.5">
                  <Package className="h-5 w-5 text-amber-700" aria-hidden="true" />
                  <Car className="h-5 w-5 text-amber-700" aria-hidden="true" />
                </div>
                <CardTitle className="text-sm">4. Patrimônio &amp; Frota</CardTitle>
                <CardDescription className="text-xs">
                  QR Code, TRB, Depreciação MCASP, Hodômetro e Alertas km/L.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-3">
                {canAccessPath(session.role, "/dashboard/patrimonio") && (
                  <Link
                    href="/dashboard/patrimonio"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg bg-amber-800 px-3 py-2 text-xs font-bold text-white hover:bg-amber-900"
                  >
                    Controle de Patrimônio
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                {canAccessPath(session.role, "/dashboard/combustivel") && (
                  <Link
                    href="/dashboard/combustivel"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line bg-surface-elevated px-3 py-2 text-xs font-bold text-ink hover:bg-surface-muted"
                  >
                    Frota &amp; Combustível
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
              </CardContent>
            </Card>
          )}

          {!canAccessPath(session.role, "/dashboard/patrimonio") &&
            !canAccessPath(session.role, "/dashboard/combustivel") && (
              <Card className="flex flex-col justify-between">
                <CardHeader>
                  <ClipboardList className="mb-1 h-5 w-5 text-civic-700" aria-hidden="true" />
                  <CardTitle className="text-sm">Portal da Transparência</CardTitle>
                  <CardDescription className="text-xs">
                    Consulta pública sem login dos dados legislativos e financeiros.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <Link
                    href="/transparencia"
                    className="inline-flex min-h-[44px] w-full items-center justify-between rounded-lg border border-line bg-surface-elevated px-3 py-2 text-xs font-bold text-ink hover:bg-surface-muted"
                  >
                    Acessar Portal Público
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            )}
        </div>
      </section>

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
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-line/60 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="navy" className="font-mono text-[10px]">
                    {log.action}
                  </Badge>
                  <span className="font-medium text-ink">
                    {log.entityType} ({log.entityId.slice(0, 12)}…)
                  </span>
                </div>
                <span className="text-ink-muted">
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

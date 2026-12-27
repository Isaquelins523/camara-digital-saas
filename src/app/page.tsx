import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Car,
  FileText,
  Gavel,
  Package,
  ShieldCheck,
  Tv,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatDateBR, formatSessionDayOfWeek } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";

export const dynamic = "force-dynamic";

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
      {/* Hero Institucional com destaque PNTP 1.2 */}
      <section className="border-b border-line bg-gradient-to-br from-civic-950 via-civic-900 to-civic-800 text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-16">
          <div className="space-y-5 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="diamond" className="bg-sky-500/20 text-sky-100 border-sky-400/40">
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                Meta PNTP 2026 — Selo Diamante
              </Badge>
              <Badge variant="green" className="bg-emerald-500/20 text-emerald-100 border-emerald-400/40">
                {essentialsCompliant}/{essentialCriteria.length} Critérios Essenciais Ativos
              </Badge>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              {chamber.name}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-slate-200">
              Ecossistema digital 100% focado no Poder Legislativo Municipal: Protocolo,
              Comissões Permanentes com trava regimental, Plenário ao Vivo em baixo custo e
              Portal da Transparência atualizado automaticamente — sem ruído de Prefeitura.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/transparencia"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-legislative-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-legislative-700"
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                Acessar Portal da Transparência
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
              >
                Acesso de Vereadores e Secretaria
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-4">
            <div className="rounded-xl border border-white/15 bg-white/10 p-4">
              <Users className="h-5 w-5 text-sky-300" aria-hidden="true" />
              <p className="mt-2 text-2xl font-extrabold">{councilorsCount}</p>
              <p className="text-xs text-slate-200">Vereadores em Exercício</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-4">
              <Gavel className="h-5 w-5 text-emerald-300" aria-hidden="true" />
              <p className="mt-2 text-2xl font-extrabold">{committees.length}</p>
              <p className="text-xs text-slate-200">Comissões Permanentes</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-4">
              <FileText className="h-5 w-5 text-amber-300" aria-hidden="true" />
              <p className="mt-2 text-2xl font-extrabold">{propositionsCount}</p>
              <p className="text-xs text-slate-200">Matérias Legislativas</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-4">
              <Package className="h-5 w-5 text-sky-200" aria-hidden="true" />
              <p className="mt-2 text-2xl font-extrabold">
                {assetsCount} / {vehiclesCount}
              </p>
              <p className="text-xs text-slate-200">Bens / Veículos Oficiais</p>
            </div>
          </div>
        </div>
      </section>

      {/* Pilares do Ecossistema */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <Gavel className="mb-2 h-6 w-6 text-civic-800" aria-hidden="true" />
              <CardTitle className="text-base">Sistema Legislativo</CardTitle>
              <CardDescription>
                Protocolo, Despacho, 4 Comissões com voto individual, Trava Regimental e Ata.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-ink-muted">
              {propositionsCount} matérias cadastradas • Regimento Interno parametrizável no banco.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Tv className="mb-2 h-6 w-6 text-legislative-700" aria-hidden="true" />
              <CardTitle className="text-base">Plenário ao Vivo</CardTitle>
              <CardDescription>
                App PWA leve para celulares Android (~R$ 1.000) com presença GPS+Wi-Fi+QR e Painel TV.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-ink-muted">
              Sessões ordinárias às {formatSessionDayOfWeek(chamber.regimentConfig?.sessionDayOfWeek)},{" "}
              {chamber.regimentConfig?.sessionStartTime ?? "19:00"}.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <ShieldCheck className="mb-2 h-6 w-6 text-sky-700" aria-hidden="true" />
              <CardTitle className="text-base">Transparência PNTP 2026</CardTitle>
              <CardDescription>
                7 Essenciais blindados, Dimensão 20 automática, e-SIC e Ouvidoria separados.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-ink-muted">
              {contractsCount} contratos com fiscais designados • Série histórica 2023–2026.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Car className="mb-2 h-6 w-6 text-amber-700" aria-hidden="true" />
              <CardTitle className="text-base">Patrimônio & Frota</CardTitle>
              <CardDescription>
                Tombamento com QR Code, TRB, depreciação MCASP e controle de combustível (km/L).
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-ink-muted">
              {assetsCount} bens públicos e {vehiclesCount} veículos integrados à Transparência.
            </CardContent>
          </Card>
        </div>

        {/* Comissões Permanentes + Proposições Recentes */}
        <div className="mt-10 grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Comissões Permanentes (RI Art. 39–60)</CardTitle>
              <CardDescription>
                3 membros por comissão • Presidente não participa • Máximo de 2 comissões por vereador.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {committees.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-line/70 bg-surface-muted/40 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="navy">{c.code}</Badge>
                      {c.isMandatoryFirst && <Badge variant="green">1ª Obrigatória</Badge>}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-ink">{c.name}</p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-ink-muted">
                    {c._count.members} membros
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Tramitação Legislativa Recente (Dimensão 20.3)</CardTitle>
              <CardDescription>
                Matérias protocoladas na {chamber.name} com histórico auditável.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {recentPropositions.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-line/70 bg-surface-elevated p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="navy">
                        {labelPtBr(p.type)} nº {String(p.number).padStart(3, "0")}/{p.year}
                      </Badge>
                      <span className="text-xs font-mono text-ink-muted">{p.protocolNumber}</span>
                    </div>
                    <Badge variant={p.status === "SANCTIONED" ? "green" : "yellow"}>
                      {labelPtBr(p.status)}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-ink">{p.summary}</p>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    Protocolado em {formatDateBR(p.protocolledAt)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}

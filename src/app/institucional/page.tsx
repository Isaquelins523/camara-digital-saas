import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Clock,
  ExternalLink,
  FileDown,
  Gavel,
  Landmark,
  Mail,
  MapPin,
  Phone,
  Scale,
  ShieldCheck,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { formatSessionDayOfWeek } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const BOARD_ROLE_ORDER: Record<string, number> = {
  PRESIDENT: 1,
  FIRST_VICE_PRESIDENT: 2,
  SECOND_VICE_PRESIDENT: 3,
  FIRST_SECRETARY: 4,
  SECOND_SECRETARY: 5,
};

function getInitials(name: string): string {
  const cleaned = name.replace(/^Ver\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default async function InstitucionalPage() {
  const chamber = await getCurrentChamber();

  if (!chamber) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-civic-950">
          Câmara Municipal não encontrada ou inativa
        </h1>
      </div>
    );
  }

  const [boardMembersRaw, committees, activeCouncilorsCount] = await Promise.all([
    prisma.councilorProfile.findMany({
      where: {
        chamberId: chamber.id,
        isActive: true,
        NOT: { boardRole: "NONE" },
      },
      select: {
        id: true,
        parliamentaryName: true,
        party: true,
        boardRole: true,
        legislature: true,
        photoUrl: true,
      },
    }),
    prisma.committee.findMany({
      where: { chamberId: chamber.id, type: "PERMANENT", isActive: true },
      orderBy: { orderIndex: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        isMandatoryFirst: true,
        _count: { select: { members: true } },
      },
    }),
    prisma.councilorProfile.count({
      where: { chamberId: chamber.id, isActive: true },
    }),
  ]);

  const boardMembers = [...boardMembersRaw].sort(
    (a, b) => (BOARD_ROLE_ORDER[a.boardRole] ?? 9) - (BOARD_ROLE_ORDER[b.boardRole] ?? 9)
  );

  const cfg = chamber.regimentConfig;
  const sessionSchedule = `${formatSessionDayOfWeek(cfg?.sessionDayOfWeek)}, às ${
    cfg?.sessionStartTime ?? "19:00"
  }`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Institucional" },
        ]}
      />

      {/* Cabeçalho Institucional */}
      <section className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="space-y-4 lg:col-span-8">
            <Badge variant="navy" dot>
              <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
              Poder Legislativo Municipal
            </Badge>
            <h1 className="text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl lg:text-4xl">
              {chamber.name}
            </h1>
            <p className="text-sm font-medium text-civic-800">{chamber.officialName}</p>
            <p className="max-w-3xl text-sm leading-relaxed text-ink-muted sm:text-base">
              Órgão independente do Poder Legislativo Municipal, responsável por elaborar leis de
              interesse local, fiscalizar a execução orçamentária e financeira do Município e
              representar a população de {chamber.municipality}
              {chamber.state ? ` — ${chamber.state}` : ""}.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 text-xs leading-relaxed text-ink-muted space-y-2.5 lg:col-span-4">
            <p className="font-bold uppercase tracking-wider text-civic-900">
              Identificação e Atendimento
            </p>
            <p className="font-mono font-semibold text-ink">CNPJ: {chamber.cnpj}</p>
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
              <span>{chamber.address}</span>
            </p>
            <p className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0 text-legislative-700" aria-hidden="true" />
              <span>
                {chamber.officeHours ?? "Segunda a sexta-feira, em horário de expediente"}
              </span>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
              <span>{chamber.phone}</span>
            </p>
            <p className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
              <span className="break-all">{chamber.email}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Mesa Diretora Atual */}
      <section className="mt-10" aria-labelledby="sec-mesa-diretora">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="sec-mesa-diretora"
              className="text-xl font-extrabold tracking-tight text-civic-950 sm:text-2xl"
            >
              Mesa Diretora Atual
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Direção dos trabalhos legislativos e serviços administrativos da Casa (
              {activeCouncilorsCount} vereadores em exercício).
            </p>
          </div>
          <Link
            href="/transparencia/vereadores"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 hover:bg-civic-50"
          >
            Ver todos os vereadores
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {boardMembers.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-sm text-ink-muted">
              A composição da Mesa Diretora está em atualização pela Secretaria Legislativa.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {boardMembers.map((member) => (
              <Card key={member.id} className="hover:shadow-elevated">
                <CardContent className="flex flex-col items-start gap-3">
                  <div className="flex w-full items-center justify-between gap-2">
                    {member.photoUrl ? (
                      <div className="relative h-14 w-14 overflow-hidden rounded-2xl border border-line bg-surface-muted">
                        <Image
                          src={member.photoUrl}
                          alt={member.parliamentaryName}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <div
                        className="flex h-14 w-14 items-center justify-center rounded-2xl bg-civic-900 text-sm font-extrabold text-white"
                        aria-hidden="true"
                      >
                        {getInitials(member.parliamentaryName)}
                      </div>
                    )}
                    <Badge variant="slate">{member.party}</Badge>
                  </div>

                  <div>
                    <Badge variant={member.boardRole === "PRESIDENT" ? "yellow" : "diamond"}>
                      <Award className="h-3 w-3" aria-hidden="true" />
                      {labelPtBr(member.boardRole)}
                    </Badge>
                    <h3 className="mt-2 text-sm font-extrabold text-civic-950">
                      {member.parliamentaryName}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Legislatura {member.legislature}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Documentos Estruturantes (Lei Orgânica, Regimento Interno e Diário Oficial) */}
      <section className="mt-12" aria-labelledby="sec-documentos-base">
        <h2
          id="sec-documentos-base"
          className="text-xl font-extrabold tracking-tight text-civic-950 sm:text-2xl"
        >
          Legislação Estruturante e Publicações Oficiais
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Acesse diretamente a Lei Orgânica, o Regimento Interno e o Diário Oficial dos Municípios.
        </p>

        <div className="mt-5 grid gap-5 md:grid-cols-3">
          <Card className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="h-5 w-5 text-civic-800" aria-hidden="true" />
                Lei Orgânica Municipal
              </CardTitle>
              <CardDescription>
                Norma fundamental que organiza o Município e define as competências dos Poderes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chamber.organicLawUrl ? (
                <a
                  href={chamber.organicLawUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-civic-900 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-civic-800"
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  Baixar Lei Orgânica (PDF)
                </a>
              ) : (
                <div className="space-y-3">
                  <p className="rounded-xl border border-line bg-surface-muted/60 p-3 text-xs text-ink-muted">
                    PDF consolidado ainda não anexado em Configurações. Consulte os atos normativos
                    publicados na Transparência.
                  </p>
                  <Link
                    href="/transparencia/leis"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 hover:bg-civic-50"
                  >
                    Ver Leis e Atos (Dim. 20.2)
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Scale className="h-5 w-5 text-legislative-700" aria-hidden="true" />
                Regimento Interno
              </CardTitle>
              <CardDescription>
                Disciplina sessões ({sessionSchedule}), prazos das comissões, votações e quóruns.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chamber.internalRegimentUrl ? (
                <a
                  href={chamber.internalRegimentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-legislative-700 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-legislative-800"
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  Baixar Regimento Interno (PDF)
                </a>
              ) : (
                <div className="space-y-3">
                  <p className="rounded-xl border border-line bg-surface-muted/60 p-3 text-xs text-ink-muted">
                    PDF do Regimento Interno ainda não anexado em Configurações. Consulte a seção
                    de Leis e Atos da Câmara.
                  </p>
                  <Link
                    href="/transparencia/leis"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 hover:bg-civic-50"
                  >
                    Ver Leis e Atos (Dim. 20.2)
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ExternalLink className="h-5 w-5 text-sky-700" aria-hidden="true" />
                Diário Oficial dos Municípios
              </CardTitle>
              <CardDescription>
                Veículo oficial de publicação de leis, resoluções, decretos legislativos e editais.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chamber.officialGazetteUrl ? (
                <a
                  href={chamber.officialGazetteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-civic-200 bg-civic-50 px-4 py-2 text-xs font-bold text-civic-950 transition-colors hover:bg-civic-100"
                >
                  Acessar Diário Oficial
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <p className="rounded-xl border border-line bg-surface-muted/60 p-3 text-xs text-ink-muted">
                  Link do Diário Oficial não informado nas configurações da Câmara.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Estrutura Organizacional & Competências do Poder Legislativo */}
      <section className="mt-12 grid gap-6 lg:grid-cols-12" aria-labelledby="sec-estrutura">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle id="sec-estrutura" className="flex items-center gap-2 text-base sm:text-lg">
              <Building2 className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Estrutura Organizacional
            </CardTitle>
            <CardDescription>
              Órgãos deliberativos, comissões técnicas e unidades de apoio administrativo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="rounded-xl border border-line bg-surface p-4">
              <p className="font-bold text-civic-950">Plenário</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Órgão máximo de deliberação da Câmara, composto pelos {cfg?.councilorsCount ?? 9}{" "}
                vereadores eleitos. Reúne-se ordinariamente às {sessionSchedule}.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4">
              <p className="font-bold text-civic-950">Comissões Permanentes ({committees.length})</p>
              <ul className="mt-2 space-y-1.5 text-xs text-ink-muted">
                {committees.map((c) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-2">
                    <span>
                      <strong className="text-civic-950">{c.code}</strong> — {c.name}
                    </span>
                    <span className="shrink-0 tabular-nums">{c._count.members} membros</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="text-xs font-bold text-civic-950">Secretaria Legislativa</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Protocolo, pautas, atas, tramitação e apoio às sessões.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="text-xs font-bold text-civic-950">Procuradoria Jurídica</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Assessoramento jurídico e controle de legalidade legislativa.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="text-xs font-bold text-civic-950">Controle Interno &amp; DPO</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Auditoria interna, PNTP 2026, patrimônio, frota e LGPD.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Gavel className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Competências do Poder Legislativo
            </CardTitle>
            <CardDescription>
              Funções constitucionais da Câmara Municipal (CF/88 Art. 29 e 31).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs leading-relaxed text-ink-muted">
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <p className="font-bold text-civic-950">Função Legislativa</p>
              <p className="mt-1">
                Discutir, emendar e votar leis municipais, Lei Orgânica, PPA, LDO, LOA, resoluções e
                decretos legislativos sobre assuntos de interesse local.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <p className="font-bold text-civic-950">Função Fiscalizadora</p>
              <p className="mt-1">
                Fiscalizar a aplicação dos recursos públicos pelo Poder Executivo, julgar as contas
                anuais do Prefeito com auxílio do Tribunal de Contas e instaurar CPIs.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <p className="font-bold text-civic-950">Função de Controle Social</p>
              <p className="mt-1">
                Promover audiências públicas, receber pedidos de informação via e-SIC e manifestações
                pela Ouvidoria Legislativa.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Link
                href="/transparencia/carta-de-servicos"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-civic-900 px-4 py-2 text-xs font-bold text-white hover:bg-civic-800"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Carta de Serviços
              </Link>
              <Link
                href="/transparencia/faq"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 hover:bg-civic-50"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                Perguntas Frequentes
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

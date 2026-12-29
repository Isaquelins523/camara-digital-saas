import React from "react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { formatSessionDayOfWeek } from "@/lib/format";
import { calculatePntpDiamondScore } from "@/lib/pntp/score";
import { ReadingProgressBar } from "@/components/home/ReadingProgressBar";
import { ScrollReveal } from "@/components/home/ScrollReveal";
import { HomeHero } from "@/components/home/HomeHero";
import { HighlightsCarousel } from "@/components/home/HighlightsCarousel";
import { CouncilorsCarousel } from "@/components/home/CouncilorsCarousel";
import { LegislativeProcessTimeline } from "@/components/home/LegislativeProcessTimeline";
import { LegislativeShowcase } from "@/components/home/LegislativeShowcase";
import { LatestNewsSection } from "@/components/home/LatestNewsSection";
import { CitizenParticipationBanner } from "@/components/home/CitizenParticipationBanner";

export const dynamic = "force-dynamic";

const BOARD_ROLE_ORDER: Record<string, number> = {
  PRESIDENT: 1,
  FIRST_VICE_PRESIDENT: 2,
  SECOND_VICE_PRESIDENT: 3,
  FIRST_SECRETARY: 4,
  SECOND_SECRETARY: 5,
  NONE: 6,
};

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
    scorecard,
    councilorsRaw,
    committeesRaw,
    propositionsCount,
    contractsCount,
    assetsCount,
    vehiclesCount,
    publishedMinutesCount,
    recentPropositionsRaw,
    recentNewsRaw,
  ] = await Promise.all([
    calculatePntpDiamondScore(chamberId),
    prisma.councilorProfile.findMany({
      where: { chamberId, isActive: true },
      select: {
        id: true,
        parliamentaryName: true,
        party: true,
        boardRole: true,
        isPartyLeader: true,
        biography: true,
        photoUrl: true,
        committeeMemberships: {
          where: { isActive: true },
          select: {
            committee: { select: { code: true, name: true } },
          },
        },
      },
    }),
    prisma.committee.findMany({
      where: { chamberId, type: "PERMANENT", isActive: true },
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
    prisma.proposition.count({ where: { chamberId } }),
    prisma.contract.count({ where: { chamberId } }),
    prisma.asset.count({ where: { chamberId, isPublic: true } }),
    prisma.vehicle.count({ where: { chamberId, isPublic: true } }),
    prisma.sessionMinutes.count({
      where: { chamberId, status: "FINALIZED_PUBLISHED" },
    }),
    prisma.proposition.findMany({
      where: { chamberId },
      orderBy: { protocolledAt: "desc" },
      take: 6,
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
    prisma.chamberNews.findMany({
      where: { chamberId, published: true },
      orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }],
      take: 3,
      select: {
        id: true,
        slug: true,
        title: true,
        summary: true,
        category: true,
        coverImageUrl: true,
        isFeatured: true,
        publishedAt: true,
      },
    }),
  ]);

  const councilors = [...councilorsRaw]
    .sort((a, b) => {
      const rankDiff = (BOARD_ROLE_ORDER[a.boardRole] ?? 9) - (BOARD_ROLE_ORDER[b.boardRole] ?? 9);
      if (rankDiff !== 0) return rankDiff;
      return a.parliamentaryName.localeCompare(b.parliamentaryName, "pt-BR");
    })
    .map((c) => ({
      id: c.id,
      parliamentaryName: c.parliamentaryName,
      party: c.party,
      boardRole: c.boardRole,
      isPartyLeader: c.isPartyLeader,
      biography: c.biography,
      photoUrl: c.photoUrl,
      committees: c.committeeMemberships.map((m) => ({
        code: m.committee.code,
        name: m.committee.name,
      })),
    }));

  const committees = committeesRaw.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    description: c.description,
    isMandatoryFirst: c.isMandatoryFirst,
    membersCount: c._count.members,
  }));

  const propositions = recentPropositionsRaw.map((p) => ({
    id: p.id,
    protocolNumber: p.protocolNumber,
    type: p.type,
    number: p.number,
    year: p.year,
    summary: p.summary,
    status: p.status,
    protocolledAt: p.protocolledAt.toISOString(),
  }));

  const latestNews = recentNewsRaw.map((n) => ({
    id: n.id,
    slug: n.slug,
    title: n.title,
    summary: n.summary,
    category: n.category,
    coverImageUrl: n.coverImageUrl,
    isFeatured: n.isFeatured,
    publishedAt: n.publishedAt.toISOString(),
  }));

  const sessionScheduleLabel = `${formatSessionDayOfWeek(
    chamber.regimentConfig?.sessionDayOfWeek
  )}, ${chamber.regimentConfig?.sessionStartTime ?? "19:00"}`;

  return (
    <div>
      <ReadingProgressBar />

      {/* Hero Cinematográfico com Orbes Ambientais, Busca Imediata e Contadores Animados */}
      <HomeHero
        chamberName={chamber.name}
        municipality={chamber.municipality}
        state={chamber.state}
        councilorsCount={councilors.length}
        propositionsCount={propositionsCount}
        assetsCount={assetsCount}
        vehiclesCount={vehiclesCount}
        pntpScorePercent={scorecard.overallScorePercent}
        essentialsCompliant={scorecard.essentialsCompliant}
        essentialsTotal={scorecard.essentialsTotal}
      />

      <div className="mx-auto max-w-7xl space-y-16 px-4 py-14 sm:px-6 lg:px-8">
        {/* Carrossel 1: Destaques Institucionais & Serviços ao Cidadão */}
        <ScrollReveal variant="fade-up">
          <HighlightsCarousel
            pntpScorePercent={scorecard.overallScorePercent}
            sessionScheduleLabel={sessionScheduleLabel}
            propositionsCount={propositionsCount}
            committeesCount={committees.length}
            publishedMinutesCount={publishedMinutesCount}
            assetsCount={assetsCount}
            vehiclesCount={vehiclesCount}
            contractsCount={contractsCount}
          />
        </ScrollReveal>

        {/* Carrossel 2: Galeria Interativa dos Vereadores em Exercício */}
        <ScrollReveal variant="fade-up" delayMs={60}>
          <CouncilorsCarousel councilors={councilors} chamberName={chamber.name} />
        </ScrollReveal>

        {/* Timeline Interativa: Como Funciona o Processo Legislativo */}
        <ScrollReveal variant="scale-in">
          <LegislativeProcessTimeline />
        </ScrollReveal>

        {/* Carrossel 3 & Vitrine Dinâmica: Tramitação Recente e Comissões Permanentes */}
        <ScrollReveal variant="fade-up">
          <LegislativeShowcase
            chamberName={chamber.name}
            propositions={propositions}
            committees={committees}
          />
        </ScrollReveal>

        {/* Últimas Notícias e Comunicados Oficiais */}
        {latestNews.length > 0 && (
          <ScrollReveal variant="fade-up">
            <LatestNewsSection items={latestNews} chamberName={chamber.name} />
          </ScrollReveal>
        )}

        {/* Faixa Final de Participação Cidadã */}
        <ScrollReveal variant="scale-in">
          <CitizenParticipationBanner
            chamberName={chamber.name}
            radarUrl={chamber.radarUrl}
          />
        </ScrollReveal>
      </div>
    </div>
  );
}

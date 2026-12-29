import React from "react";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import {
  ChamberSettingsClient,
  type SettingsChamberData,
  type SettingsCouncilorItem,
  type SettingsRegimentData,
  type SettingsUserItem,
} from "@/components/configuracoes/ChamberSettingsClient";

export const dynamic = "force-dynamic";

export default async function ChamberSettingsPage() {
  const [session, currentChamber] = await Promise.all([
    requireRole(["SUPER_ADMIN", "CHAMBER_ADMIN"]),
    getCurrentChamber(),
  ]);

  if (!currentChamber) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Breadcrumbs
          items={[
            { label: "Início", href: "/" },
            { label: "Painel Interno", href: "/dashboard" },
            { label: "Configurações, Equipe e Vereadores" },
          ]}
        />
        <AlertBanner variant="danger" title="Câmara não encontrada ou inativa">
          Não foi possível localizar uma Câmara ativa para o domínio ou parâmetro de
          acesso atual. Verifique o endereço utilizado ou acione o Super
          Administrador da plataforma.
        </AlertBanner>
      </div>
    );
  }

  const chamberId = currentChamber.id;

  const [regimentConfig, users, councilors] = await Promise.all([
    prisma.chamberRegimentConfig.findUnique({
      where: { chamberId },
    }),
    prisma.user.findMany({
      where: { chamberId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        chamberId: true,
        name: true,
        email: true,
        role: true,
        cpfMasked: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        councilorProfile: {
          select: {
            id: true,
            parliamentaryName: true,
            party: true,
            boardRole: true,
            isActive: true,
          },
        },
      },
    }),
    prisma.councilorProfile.findMany({
      where: { chamberId },
      orderBy: [{ isActive: "desc" }, { parliamentaryName: "asc" }],
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    }),
  ]);

  const serializedChamber: SettingsChamberData = {
    id: currentChamber.id,
    slug: currentChamber.slug,
    customDomain: currentChamber.customDomain,
    name: currentChamber.name,
    officialName: currentChamber.officialName,
    cnpj: currentChamber.cnpj,
    municipality: currentChamber.municipality,
    state: currentChamber.state,
    address: currentChamber.address,
    phone: currentChamber.phone,
    email: currentChamber.email,
    officeHours: currentChamber.officeHours,
    websiteUrl: currentChamber.websiteUrl,
    instagramUrl: currentChamber.instagramUrl,
    officialGazetteUrl: currentChamber.officialGazetteUrl,
    esicEmail: currentChamber.esicEmail,
    ouvidoriaEmail: currentChamber.ouvidoriaEmail,
    organicLawUrl: currentChamber.organicLawUrl,
    internalRegimentUrl: currentChamber.internalRegimentUrl,
    radarUrl: currentChamber.radarUrl,
    youtubeChannelUrl: currentChamber.youtubeChannelUrl,
    logoUrl: currentChamber.logoUrl,
    dpoName: currentChamber.dpoName,
    dpoEmail: currentChamber.dpoEmail,
    dpoPhone: currentChamber.dpoPhone,
    primaryColor: currentChamber.primaryColor,
    secondaryColor: currentChamber.secondaryColor,
    accentColor: currentChamber.accentColor,
    privacyPolicyUpdatedAt: currentChamber.privacyPolicyUpdatedAt.toISOString(),
    isActive: currentChamber.isActive,
  };

  const serializedRegiment: SettingsRegimentData = {
    councilorsCount: regimentConfig?.councilorsCount ?? 9,
    maxCommitteesPerCouncilor: regimentConfig?.maxCommitteesPerCouncilor ?? 2,
    presidentCanJoinCommittee: regimentConfig?.presidentCanJoinCommittee ?? false,
    sessionDayOfWeek: regimentConfig?.sessionDayOfWeek ?? 5,
    sessionStartTime: regimentConfig?.sessionStartTime ?? "19:00",
    sessionMaxDurationMinutes: regimentConfig?.sessionMaxDurationMinutes ?? 180,
    minSessionsPerMonth: regimentConfig?.minSessionsPerMonth ?? 4,
    pequenoExpedienteMinutes: regimentConfig?.pequenoExpedienteMinutes ?? 30,
    grandeExpedienteMinutes: regimentConfig?.grandeExpedienteMinutes ?? 45,
    ordemDoDiaMinutes: regimentConfig?.ordemDoDiaMinutes ?? 60,
    consideracoesFinaisMinutes: regimentConfig?.consideracoesFinaisMinutes ?? 45,
    protocolAdvanceHours: regimentConfig?.protocolAdvanceHours ?? 48,
    agendaDeliveryAdvanceHours: regimentConfig?.agendaDeliveryAdvanceHours ?? 24,
    committeeDeadlineOrdinaryDays:
      regimentConfig?.committeeDeadlineOrdinaryDays ?? 10,
    committeeDeadlineUrgencyDays: regimentConfig?.committeeDeadlineUrgencyDays ?? 5,
    committeeDeadlineSpecialDays: regimentConfig?.committeeDeadlineSpecialDays ?? 20,
    committeeViewRequestDays: regimentConfig?.committeeViewRequestDays ?? 3,
    committeeAvocationHours: regimentConfig?.committeeAvocationHours ?? 48,
    lomAmendmentIntersticeDays: regimentConfig?.lomAmendmentIntersticeDays ?? 10,
    autographDeadlineBusinessDays:
      regimentConfig?.autographDeadlineBusinessDays ?? 10,
    sanctionVetoDeadlineBusinessDays:
      regimentConfig?.sanctionVetoDeadlineBusinessDays ?? 15,
    vetoJudgmentDeadlineDays: regimentConfig?.vetoJudgmentDeadlineDays ?? 30,
    mayorAccountsDeadlineDays: regimentConfig?.mayorAccountsDeadlineDays ?? 90,
    officialGazetteDeadlineDays:
      regimentConfig?.officialGazetteDeadlineDays ?? 10,
    duodecimoDueDay: regimentConfig?.duodecimoDueDay ?? 20,
    plenaryLatitude: regimentConfig?.plenaryLatitude ?? -5.8266,
    plenaryLongitude: regimentConfig?.plenaryLongitude ?? -42.7397,
    plenaryRadiusMeters: regimentConfig?.plenaryRadiusMeters ?? 150,
    plenaryWifiCidrs: regimentConfig?.plenaryWifiCidrs ?? [
      "127.0.0.1/32",
      "::1/128",
      "192.168.10.0/24",
    ],
    qrRotationSeconds: regimentConfig?.qrRotationSeconds ?? 60,
  };

  const serializedUsers: SettingsUserItem[] = users.map((u) => ({
    id: u.id,
    chamberId: u.chamberId,
    name: u.name,
    email: u.email,
    role: u.role,
    cpfMasked: u.cpfMasked,
    phone: u.phone,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
    councilorProfile: u.councilorProfile,
  }));

  const serializedCouncilors: SettingsCouncilorItem[] = councilors.map((c) => ({
    id: c.id,
    chamberId: c.chamberId,
    userId: c.userId,
    parliamentaryName: c.parliamentaryName,
    party: c.party,
    legislature: c.legislature,
    boardRole: c.boardRole,
    isPartyLeader: c.isPartyLeader,
    biography: c.biography,
    photoUrl: c.photoUrl,
    isActive: c.isActive,
    mandateStart: c.mandateStart.toISOString(),
    mandateEnd: c.mandateEnd.toISOString(),
    user: c.user,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Configurações, Equipe e Vereadores" },
        ]}
      />
      <ChamberSettingsClient
        initialChamber={serializedChamber}
        initialRegiment={serializedRegiment}
        initialUsers={serializedUsers}
        initialCouncilors={serializedCouncilors}
        currentUserId={session.userId}
        currentUserRole={session.role}
      />
    </div>
  );
}

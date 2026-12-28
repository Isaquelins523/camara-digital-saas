import React from "react";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import {
  SuperAdminChambersClient,
  type AdminChamberItem,
} from "@/components/admin/SuperAdminChambersClient";

export const dynamic = "force-dynamic";

export default async function SuperAdminChambersPage() {
  await requireRole(["SUPER_ADMIN"]);

  const chambers = await prisma.chamber.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: {
          users: true,
          councilorProfiles: true,
          propositions: true,
        },
      },
    },
  });

  const serializedChambers: AdminChamberItem[] = chambers.map((c) => ({
    id: c.id,
    slug: c.slug,
    customDomain: c.customDomain,
    name: c.name,
    officialName: c.officialName,
    cnpj: c.cnpj,
    municipality: c.municipality,
    state: c.state,
    isActive: c.isActive,
    primaryColor: c.primaryColor,
    secondaryColor: c.secondaryColor,
    accentColor: c.accentColor,
    createdAt: c.createdAt.toISOString(),
    _count: {
      users: c._count.users,
      councilors: c._count.councilorProfiles,
      propositions: c._count.propositions,
    },
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Gestão SaaS — Câmaras" },
        ]}
      />
      <SuperAdminChambersClient initialChambers={serializedChambers} />
    </div>
  );
}

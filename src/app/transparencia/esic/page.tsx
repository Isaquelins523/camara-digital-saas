import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { getCriterionAndDeclarations } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { EsicClient } from "@/components/transparencia/EsicClient";
import { AlertBanner } from "@/components/ui/AlertBanner";

export const dynamic = "force-dynamic";

export default async function EsicPage() {
  const chamber = await getCurrentChamber();
  if (!chamber) notFound();

  const [meta, total, answered, open] = await Promise.all([
    getCriterionAndDeclarations(chamber.id, ["12.1"]),
    prisma.esicRequest.count({ where: { chamberId: chamber.id } }),
    prisma.esicRequest.count({
      where: { chamberId: chamber.id, status: { in: ["ANSWERED", "CLOSED"] } },
    }),
    prisma.esicRequest.count({
      where: { chamberId: chamber.id, status: { in: ["OPEN", "IN_PROGRESS", "EXTENDED"] } },
    }),
  ]);

  return (
    <TransparencyShell
      currentSlug="esic"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "e-SIC — Acesso à Informação (12.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["12.1"]}
        title="12.1 — Serviço de Informação ao Cidadão (e-SIC)"
        subtitle="Pedidos formais de acesso à informação pública regidos pela Lei nº 12.527/2011 (LAI)."
        lastRealUpdatedAt={meta.realUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <AlertBanner variant="info" title="Canal exclusivo LAI — Separado da Ouvidoria" className="mt-6">
        Este módulo trata exclusivamente pedidos de documentos e informações públicas (protocolo{" "}
        <code>ESIC-AAAA-NNNN</code>). Para sugestões, elogios, reclamações ou denúncias, utilize a{" "}
        <Link href="/transparencia/ouvidoria" className="font-bold underline">
          Ouvidoria Legislativa (Dimensão 14)
        </Link>
        .
      </AlertBanner>

      <EsicClient stats={{ total, answered, open }} />
    </TransparencyShell>
  );
}

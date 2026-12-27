import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { getCriterionAndDeclarations } from "@/lib/pntp/queries";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { RealUpdateBanner } from "@/components/transparencia/RealUpdateBanner";
import { OuvidoriaClient } from "@/components/transparencia/OuvidoriaClient";
import { AlertBanner } from "@/components/ui/AlertBanner";

export const dynamic = "force-dynamic";

export default async function OuvidoriaPage() {
  const chamber = await getCurrentChamber();
  if (!chamber) notFound();

  const [meta, total, responded, pending] = await Promise.all([
    getCriterionAndDeclarations(chamber.id, ["14.1"]),
    prisma.ombudsmanManifestation.count({ where: { chamberId: chamber.id } }),
    prisma.ombudsmanManifestation.count({
      where: { chamberId: chamber.id, status: "RESPONDED" },
    }),
    prisma.ombudsmanManifestation.count({
      where: { chamberId: chamber.id, status: { in: ["RECEIVED", "IN_ANALYSIS"] } },
    }),
  ]);

  return (
    <TransparencyShell
      currentSlug="ouvidoria"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Transparência", href: "/transparencia" },
        { label: "Ouvidoria Legislativa (14.1)" },
      ]}
    >
      <RealUpdateBanner
        pntpCodes={["14.1"]}
        title="14.1 — Ouvidoria Legislativa"
        subtitle="Canal independente para manifestações cidadãs (reclamações, sugestões, elogios, solicitações e denúncias)."
        lastRealUpdatedAt={meta.realUpdatedAt}
        radarUrl={chamber.radarUrl}
      />

      <AlertBanner
        variant="info"
        title="Canal de Ouvidoria — Independente do e-SIC"
        className="mt-6"
      >
        Protocolos da Ouvidoria seguem o padrão <code>OUV-AAAA-NNNN</code> e permitem envio
        anônimo. Para solicitar documentos oficiais via Lei de Acesso à Informação, acesse o{" "}
        <Link href="/transparencia/esic" className="font-bold underline">
          e-SIC (Dimensão 12)
        </Link>
        .
      </AlertBanner>

      <OuvidoriaClient stats={{ total, responded, pending }} />
    </TransparencyShell>
  );
}

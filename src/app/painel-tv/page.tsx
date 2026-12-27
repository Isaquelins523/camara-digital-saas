import React from "react";
import { notFound } from "next/navigation";
import { getCurrentChamber } from "@/lib/tenant";
import { buildPublicTvSnapshot } from "@/lib/plenary/snapshot";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { PainelTvView } from "@/components/plenario/PainelTvView";

export const dynamic = "force-dynamic";

export default async function PainelTvPage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const [chamber, params] = await Promise.all([getCurrentChamber(), searchParams]);
  if (!chamber) {
    notFound();
  }

  const snapshot = await buildPublicTvSnapshot(chamber.id, {
    sessionId: params.sessionId,
    rotateQr: true,
  });
  if (!snapshot) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-3 sm:px-6">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel TV do Plenário" },
        ]}
      />
      <PainelTvView initialSnapshot={snapshot} />
    </div>
  );
}

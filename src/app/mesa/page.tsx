import React from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getCurrentChamber } from "@/lib/tenant";
import { buildMesaSnapshot } from "@/lib/plenary/snapshot";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { MesaConsoleView } from "@/components/plenario/MesaConsoleView";

export const dynamic = "force-dynamic";

export default async function MesaPage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const [, chamber, params] = await Promise.all([
    requireRole([
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "LEGISLATIVE_SECRETARY",
    ]),
    getCurrentChamber(),
    searchParams,
  ]);

  if (!chamber) {
    notFound();
  }
  const snapshot = await buildMesaSnapshot(chamber.id, params.sessionId);
  if (!snapshot) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Mesa Diretora" },
        ]}
      />
      <MesaConsoleView initialSnapshot={snapshot} />
    </div>
  );
}

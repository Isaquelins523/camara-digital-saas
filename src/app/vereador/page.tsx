import React from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getCurrentChamber } from "@/lib/tenant";
import { buildVereadorSnapshot } from "@/lib/plenary/snapshot";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { VereadorPwaView } from "@/components/plenario/VereadorPwaView";

export const dynamic = "force-dynamic";

export default async function VereadorPage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const [session, chamber, params] = await Promise.all([
    requireRole(["SUPER_ADMIN", "PRESIDENT", "BOARD_MEMBER", "COUNCILOR"]),
    getCurrentChamber(),
    searchParams,
  ]);

  if (!chamber) {
    notFound();
  }
  const snapshot = await buildVereadorSnapshot(
    chamber.id,
    session.councilorId,
    params.sessionId
  );
  if (!snapshot) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "App do Vereador" },
        ]}
      />
      <VereadorPwaView initialSnapshot={snapshot} />
    </div>
  );
}

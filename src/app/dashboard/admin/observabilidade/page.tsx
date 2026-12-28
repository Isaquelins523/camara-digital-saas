import React from "react";
import { requireRole } from "@/lib/auth";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { ObservabilityDashboardClient } from "@/components/admin/ObservabilityDashboardClient";

export const dynamic = "force-dynamic";

export default async function ObservabilidadeAdminPage() {
  await requireRole(["SUPER_ADMIN"]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Observabilidade & Saúde" },
        ]}
      />
      <ObservabilityDashboardClient />
    </div>
  );
}

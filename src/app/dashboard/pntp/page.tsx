import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import { calculatePntpDiamondScore } from "@/lib/pntp/score";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { PntpControlDashboardClient } from "@/components/transparencia/PntpControlDashboardClient";

export const dynamic = "force-dynamic";

export default async function PntpDashboardPage() {
  const session = await requirePermission("pntp:alerts_view");
  const chamberId = session.chamberId;

  const [scorecard, openAlerts, esicRequests, ombudsmanManifestations] = await Promise.all([
    calculatePntpDiamondScore(chamberId),
    prisma.pntpAlertNotification.findMany({
      where: { chamberId, resolvedAt: null },
      orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
    }),
    prisma.esicRequest.findMany({
      where: { chamberId },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.ombudsmanManifestation.findMany({
      where: { chamberId },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  const serializedAlerts = openAlerts.map((a) => ({
    id: a.id,
    sourceType: a.sourceType,
    sourceId: a.sourceId,
    severity: a.severity,
    title: a.title,
    message: a.message,
    recipientRole: a.recipientRole,
    escalatedToInternalControl: a.escalatedToInternalControl,
    createdAt: a.createdAt.toISOString(),
  }));

  const serializedEsic = esicRequests.map((r) => ({
    id: r.id,
    protocolNumber: r.protocolNumber,
    requesterName: r.requesterName,
    requesterCpfMasked: r.requesterCpfMasked,
    subject: r.subject,
    description: r.description,
    status: r.status,
    dueDate: r.dueDate.toISOString(),
    responseText: r.responseText,
  }));

  const serializedOuv = ombudsmanManifestations.map((m) => ({
    id: m.id,
    protocolNumber: m.protocolNumber,
    type: m.type,
    isAnonymous: m.isAnonymous,
    citizenName: m.citizenName,
    subject: m.subject,
    description: m.description,
    status: m.status,
    responseText: m.responseText,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Central PNTP 2026 & Alertas" },
        ]}
      />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Central de Controle PNTP 2026 — Selo Diamante
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Monitoramento em tempo real dos 7 Essenciais, semáforo de prazos, não ocorrência,
            importação CSV/XLSX e atendimento e-SIC/Ouvidoria.
          </p>
        </div>

        <Link
          href="/transparencia"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-legislative-700 px-4 py-2 text-sm font-bold text-white hover:bg-legislative-800"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Abrir Portal Público
        </Link>
      </div>

      <PntpControlDashboardClient
        initialScorecard={scorecard}
        openAlerts={serializedAlerts}
        esicRequests={serializedEsic}
        ombudsmanManifestations={serializedOuv}
        canManageTransparency={hasPermission(session.role, "transparency:manage")}
        canDeclareNonOccurrence={hasPermission(
          session.role,
          "transparency:declare_non_occurrence"
        )}
      />
    </div>
  );
}

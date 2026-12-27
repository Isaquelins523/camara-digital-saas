import React from "react";
import { redirect } from "next/navigation";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { LoginForm } from "@/components/auth/LoginForm";
import { getCurrentChamber } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const [session, chamber, params] = await Promise.all([
    getSession(),
    getCurrentChamber(),
    searchParams,
  ]);

  if (
    session &&
    (session.role === "SUPER_ADMIN" || (chamber && session.chamberId === chamber.id))
  ) {
    redirect("/dashboard");
  }

  if (!chamber) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <Breadcrumbs items={[{ label: "Início", href: "/" }, { label: "Acesso Interno" }]} />
        <AlertBanner variant="danger" title="Câmara Municipal não encontrada ou inativa">
          O endereço ou identificador de Câmara solicitado não corresponde a uma Câmara ativa na
          plataforma. Verifique o subdomínio ou contate o suporte técnico.
        </AlertBanner>
      </div>
    );
  }

  const showDemoAccounts =
    chamber.slug === "angical-pi" &&
    (process.env.NODE_ENV !== "production" || process.env.SHOW_DEMO_ACCOUNTS === "true");

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div data-portal-chrome="true">
        <Breadcrumbs items={[{ label: "Início", href: "/" }, { label: "Acesso Interno" }]} />
      </div>

      <LoginForm
        chamberSlug={chamber.slug}
        chamberName={chamber.name}
        municipality={chamber.municipality}
        state={chamber.state}
        nextPath={params.next}
        initialError={params.error}
        showDemoAccounts={showDemoAccounts}
      />
    </div>
  );
}

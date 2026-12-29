import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AccessibilityProvider } from "@/components/accessibility/AccessibilityProvider";
import { AccessibilityBar } from "@/components/accessibility/AccessibilityBar";
import { PortalHeader } from "@/components/layout/PortalHeader";
import { PortalFooter } from "@/components/layout/PortalFooter";
import { PwaShellController } from "@/components/pwa/PwaShellController";
import { getCurrentChamber } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Câmara Digital SaaS — Poder Legislativo Municipal",
  description:
    "Sistema Legislativo Integrado, Plenário ao Vivo e Portal da Transparência Exclusivo da Câmara (PNTP 2026 — Selo Diamante).",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Plenário",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f2a4a",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [chamber, rawSession] = await Promise.all([
    getCurrentChamber().catch(() => null),
    getSession().catch(() => null),
  ]);

  // Isolamento SaaS no cabeçalho: nunca exibe sessão de outra Câmara ou em tenant inexistente/inativo
  const session =
    rawSession &&
    (rawSession.role === "SUPER_ADMIN" ||
      (chamber !== null && rawSession.chamberId === chamber.id))
      ? rawSession
      : null;

  const fallbackChamber = chamber ?? {
    name: "Câmara Digital SaaS",
    officialName: "Plataforma Legislativa Municipal",
    cnpj: "Não informado",
    municipality: "Plataforma Multi-Câmara",
    state: "",
    address: "Endereço institucional não informado",
    phone: "Não informado",
    email: "Não informado",
    officeHours: null,
    instagramUrl: null,
    youtubeChannelUrl: null,
    officialGazetteUrl: null,
    esicEmail: null,
    ouvidoriaEmail: null,
    logoUrl: null,
    dpoName: "Encarregado de Dados (LGPD)",
    dpoEmail: "Não informado",
    privacyPolicyUpdatedAt: null,
    radarUrl: "https://radardatransparencia.atricon.org.br/",
  };

  return (
    <html lang="pt-BR">
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <AccessibilityProvider>
          <PwaShellController chamberName={fallbackChamber.name} />
          <div data-portal-chrome="true">
            <AccessibilityBar />
            <PortalHeader chamber={fallbackChamber} session={session} />
          </div>
          <main id="conteudo-principal" className="flex-1">
            {children}
          </main>
          <div data-portal-chrome="true">
            <PortalFooter chamber={fallbackChamber} />
          </div>
        </AccessibilityProvider>
      </body>
    </html>
  );
}

import React from "react";
import Link from "next/link";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { GROUP_LABELS, TRANSPARENCY_ROUTES, type TransparencyGroup } from "@/lib/pntp/catalog";

export const dynamic = "force-dynamic";

export default function SitemapPage() {
  const groups: TransparencyGroup[] = [
    "ESSENCIAIS",
    "FINANCEIRO_CONTRATOS",
    "CONTROLE_SOCIAL_LGPD",
    "LEGISLATIVO_DIM20",
    "GESTAO_INTERNA",
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Início", href: "/" }, { label: "Mapa do Site" }]} />
      <h1 className="text-2xl font-extrabold text-civic-950 sm:text-3xl">
        Mapa do Site — Acessibilidade WCAG 2.1 AA (PNTP Dim. 13)
      </h1>
      <p className="mt-2 text-sm text-ink-muted">
        Navegação estruturada e sem barreiras para todas as {TRANSPARENCY_ROUTES.length} consultas
        do Portal da Transparência, páginas institucionais, documentos legais LGPD e módulos
        internos da Câmara Municipal.
      </p>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {groups.map((grp) => (
          <Card key={grp}>
            <CardHeader>
              <CardTitle className="text-base">{GROUP_LABELS[grp]}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                {TRANSPARENCY_ROUTES.filter((r) => r.group === grp).map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="font-medium text-civic-800 hover:underline">
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Institucional, Notícias e Documentos Legais (LGPD)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/" className="font-medium text-civic-800 hover:underline">
                  Página Inicial Institucional da Câmara
                </Link>
              </li>
              <li>
                <Link href="/institucional" className="font-medium text-civic-800 hover:underline">
                  Institucional, Mesa Diretora, Lei Orgânica e Regimento
                </Link>
              </li>
              <li>
                <Link href="/noticias" className="font-medium text-civic-800 hover:underline">
                  Notícias e Comunicados Oficiais
                </Link>
              </li>
              <li>
                <Link
                  href="/politica-de-privacidade"
                  className="font-medium text-civic-800 hover:underline"
                >
                  Política de Privacidade (LGPD)
                </Link>
              </li>
              <li>
                <Link
                  href="/politica-de-cookies"
                  className="font-medium text-civic-800 hover:underline"
                >
                  Política de Cookies
                </Link>
              </li>
              <li>
                <Link href="/termos-de-uso" className="font-medium text-civic-800 hover:underline">
                  Termos de Uso do Portal
                </Link>
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Acesso Interno, Plenário e Sistema</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/transparencia" className="font-medium text-civic-800 hover:underline">
                  Hub do Portal da Transparência (PNTP 2026)
                </Link>
              </li>
              <li>
                <Link href="/painel-tv" className="font-medium text-civic-800 hover:underline">
                  Painel Eletrônico TV do Plenário (Público)
                </Link>
              </li>
              <li>
                <Link href="/login" className="font-medium text-civic-800 hover:underline">
                  Autenticação por Perfil (Vereador, Mesa, Secretaria, Controle Interno)
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="font-medium text-civic-800 hover:underline">
                  Painel Interno da Câmara (RBAC)
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard/noticias"
                  className="font-medium text-civic-800 hover:underline"
                >
                  Gestão de Notícias e Comunicados
                </Link>
              </li>
              <li>
                <Link href="/dashboard/pntp" className="font-medium text-civic-800 hover:underline">
                  Central de Controle PNTP 2026 &amp; Alertas
                </Link>
              </li>
              <li>
                <Link href="/api/health" className="font-medium text-civic-800 hover:underline">
                  Saúde da Plataforma (/api/health)
                </Link>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

import React from "react";
import Link from "next/link";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default function SitemapPage() {
  const sections = [
    {
      title: "Portal Público & Transparência (Acesso Livre — PNTP 1.1)",
      links: [
        { href: "/", label: "Página Inicial Institucional da Câmara" },
        { href: "/transparencia", label: "Portal da Transparência — Visão Geral & 7 Critérios Essenciais" },
        { href: "/mapa-do-site", label: "Mapa do Site & Acessibilidade WCAG 2.1 AA" },
      ],
    },
    {
      title: "Acesso Interno & Módulos da Câmara (RBAC)",
      links: [
        { href: "/login", label: "Autenticação por Perfil (Vereador, Mesa, Secretaria, Controle)" },
        { href: "/dashboard", label: "Painel Central do Ecossistema Câmara Digital" },
      ],
    },
    {
      title: "API & Saúde da Plataforma",
      links: [
        { href: "/api/health", label: "Verificação de Saúde do Sistema e Banco de Dados (/api/health)" },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Início", href: "/" }, { label: "Mapa do Site" }]} />
      <h1 className="text-2xl font-extrabold text-civic-950 sm:text-3xl">
        Mapa do Site — Acessibilidade WCAG 2.1 AA
      </h1>
      <p className="mt-2 text-sm text-ink-muted">
        Navegação estruturada de todas as áreas públicas e institucionais da Câmara Municipal,
        em conformidade com a Dimensão 13 da Cartilha PNTP 2026.
      </p>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {sections.map((section) => (
          <Card key={section.title}>
            <CardHeader>
              <CardTitle className="text-base">{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                {section.links.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="font-medium text-civic-800 hover:underline">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

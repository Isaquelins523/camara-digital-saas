import React from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function PoliticaDeCookiesPage() {
  const chamber = await getCurrentChamber();
  const name = chamber?.name ?? "Câmara Municipal";
  const cnpj = chamber?.cnpj ?? "Não informado";
  const dpoName = chamber?.dpoName ?? "Encarregado de Dados (DPO)";
  const dpoEmail = chamber?.dpoEmail ?? chamber?.email ?? "Não informado";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Política de Cookies" },
        ]}
      />

      <article className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-10">
        <Badge variant="navy" dot>
          <Cookie className="h-3.5 w-3.5" aria-hidden="true" />
          Transparência Digital &amp; LGPD
        </Badge>

        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
          Política de Cookies — {name}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          CNPJ: <code>{cnpj}</code> • Este portal não utiliza cookies de publicidade nem
          rastreamento comercial de terceiros.
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink">
          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">1. O que são cookies?</h2>
            <p className="text-ink-muted">
              Cookies e armazenamento local (<code>localStorage</code>) são pequenos registros
              salvos pelo navegador para garantir o funcionamento seguro de sessões autenticadas e
              lembrar escolhas de acessibilidade feitas pelo próprio usuário.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-civic-950">
              2. Categorias Utilizadas neste Portal
            </h2>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-bold text-civic-950">
                Cookies Estritamente Necessários (Sempre Ativos)
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Utilizados exclusivamente para autenticação de sessão interna de vereadores e
                servidores (cookie <code>HttpOnly</code>, <code>SameSite=Lax</code>, assinado com
                JWT) e segurança contra acessos indevidos. A consulta pública ao Portal da
                Transparência funciona normalmente sem qualquer cookie de login.
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-bold text-civic-950">
                Preferências de Acessibilidade (Opcional — Armazenamento Local)
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Salva no seu próprio dispositivo o tamanho da fonte (<code>A- / A / A+</code>), o
                modo <strong>Alto Contraste (WCAG 2.1 AA)</strong> e sua preferência de cookies,
                evitando que você precise reconfigurar a acessibilidade a cada página visitada.
              </p>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">
              3. Como Gerenciar suas Preferências
            </h2>
            <p className="text-ink-muted">
              Você pode revisar ou alterar suas preferências a qualquer momento pelo botão{" "}
              <strong>&ldquo;Preferências de Cookies&rdquo;</strong> no rodapé do portal ou
              diretamente nas configurações do seu navegador. Dúvidas podem ser encaminhadas ao
              Encarregado de Dados ({dpoName} — <strong>{dpoEmail}</strong>).
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap gap-3 border-t border-line pt-6 text-xs font-bold">
          <Link href="/politica-de-privacidade" className="text-civic-800 hover:underline">
            Política de Privacidade
          </Link>
          <span className="text-slate-300">•</span>
          <Link href="/termos-de-uso" className="text-civic-800 hover:underline">
            Termos de Uso
          </Link>
        </div>
      </article>
    </div>
  );
}

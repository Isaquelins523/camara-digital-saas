import React from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function TermosDeUsoPage() {
  const chamber = await getCurrentChamber();
  const name = chamber?.name ?? "Câmara Municipal";
  const officialName = chamber?.officialName ?? "Poder Legislativo Municipal";
  const cnpj = chamber?.cnpj ?? "Não informado";
  const email = chamber?.email ?? "Não informado";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Termos de Uso" },
        ]}
      />

      <article className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-10">
        <Badge variant="navy" dot>
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          Portal Oficial do Poder Legislativo
        </Badge>

        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
          Termos de Uso — {name}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {officialName} • CNPJ: <code>{cnpj}</code>
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink">
          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">1. Objeto e Acesso Público</h2>
            <p className="text-ink-muted">
              Este portal institucional e o Portal da Transparência da {name} têm como objetivo
              garantir o acesso gratuito, contínuo e aberto da sociedade às informações
              legislativas, administrativas, orçamentárias e fiscais do Poder Legislativo Municipal.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">
              2. Uso dos Dados Abertos e Documentos Públicos
            </h2>
            <p className="text-ink-muted">
              Os conjuntos de dados disponibilizados em formatos abertos (<code>CSV</code>,{" "}
              <code>XLSX</code>, <code>JSON</code> e <code>PDF</code>) podem ser livremente
              consultados, reutilizados e compartilhados para fins de controle social, jornalismo,
              pesquisa acadêmica ou auditoria, desde que preservada a integridade da informação e
              citada a fonte oficial ({name}).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">
              3. Responsabilidades nos Canais Interativos
            </h2>
            <p className="text-ink-muted">
              Ao utilizar o e-SIC, a Ouvidoria Legislativa ou a Pesquisa de Satisfação, o usuário
              compromete-se a fornecer informações verídicas e a não praticar atos ilícitos,
              tentativas de invasão, envio automatizado abusivo ou uso indevido de dados pessoais de
              terceiros.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">
              4. Acesso Restrito e Trilha de Auditoria
            </h2>
            <p className="text-ink-muted">
              As áreas administrativas e plenárias internas (<code>/dashboard</code>,{" "}
              <code>/mesa</code>, <code>/vereador</code>) são de uso exclusivo de parlamentares e
              servidores autorizados da {name}, com credenciais individuais e intransferíveis e
              registro permanente em trilha de auditoria.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">5. Contato Oficial</h2>
            <p className="text-ink-muted">
              Para esclarecimentos sobre estes Termos de Uso ou indisponibilidade de documentos,
              entre em contato pelo e-mail <strong>{email}</strong> ou pelos canais disponíveis na{" "}
              <Link
                href="/transparencia/carta-de-servicos"
                className="font-bold text-civic-800 hover:underline"
              >
                Carta de Serviços ao Usuário
              </Link>
              .
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap gap-3 border-t border-line pt-6 text-xs font-bold">
          <Link href="/politica-de-privacidade" className="text-civic-800 hover:underline">
            Política de Privacidade
          </Link>
          <span className="text-slate-300">•</span>
          <Link href="/politica-de-cookies" className="text-civic-800 hover:underline">
            Política de Cookies
          </Link>
        </div>
      </article>
    </div>
  );
}

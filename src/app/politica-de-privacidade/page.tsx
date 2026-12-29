import React from "react";
import Link from "next/link";
import { Lock, ShieldCheck } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function PoliticaDePrivacidadePage() {
  const chamber = await getCurrentChamber();

  const name = chamber?.name ?? "Câmara Municipal";
  const officialName = chamber?.officialName ?? "Poder Legislativo Municipal";
  const cnpj = chamber?.cnpj ?? "Não informado";
  const address = chamber?.address ?? "Sede oficial do Poder Legislativo Municipal";
  const email = chamber?.email ?? "Não informado";
  const dpoName = chamber?.dpoName ?? "Encarregado pelo Tratamento de Dados (DPO)";
  const dpoEmail = chamber?.dpoEmail ?? email;
  const dpoPhone = chamber?.dpoPhone ?? chamber?.phone ?? "Não informado";
  const updatedAt = chamber?.privacyPolicyUpdatedAt
    ? formatDateBR(chamber.privacyPolicyUpdatedAt)
    : "Vigente";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Política de Privacidade (LGPD)" },
        ]}
      />

      <article className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="green" dot>
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            LGPD — Lei nº 13.709/2018
          </Badge>
          <Badge variant="slate">Atualizada em {updatedAt}</Badge>
        </div>

        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
          Política de Privacidade — {name}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          Controlador: <strong>{officialName}</strong> • CNPJ: <code>{cnpj}</code> • {address}
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink">
          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">1. Finalidade e Base Legal</h2>
            <p className="text-ink-muted">
              A {name} realiza o tratamento de dados pessoais exclusivamente para o cumprimento de
              obrigações legais e regulatórias (Art. 7º, II, da LGPD) e para a execução de políticas
              públicas de transparência ativa e controle social previstas na Constituição Federal, na
              Lei de Acesso à Informação (Lei nº 12.527/2011) e no Programa Nacional de
              Transparência Pública (PNTP 2026).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">
              2. Dados Coletados nos Canais Digitais
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-ink-muted">
              <li>
                <strong>Navegação no Portal Público e Transparência:</strong> acesso totalmente
                livre sem cadastro, sem coleta de perfil comercial ou rastreamento publicitário.
              </li>
              <li>
                <strong>e-SIC (Pedido de Informação):</strong> nome, e-mail e descrição do pedido
                fornecidos voluntariamente pelo solicitante para tramitação e resposta no prazo
                legal, com sigilo de contato pessoal.
              </li>
              <li>
                <strong>Ouvidoria Legislativa:</strong> dados opcionais quando o cidadão opta por
                se identificar; é garantido o envio anônimo sem exigência de dados pessoais.
              </li>
              <li>
                <strong>Acesso Interno (Vereadores e Servidores):</strong> registros de sessão,
                autenticação e trilha de auditoria imutável (IP, data/hora e ação executada) para
                segurança jurídica e controle interno.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">
              3. Mascaramento de Dados e Segurança
            </h2>
            <p className="text-ink-muted">
              Todos os registros públicos de pessoal, folha de pagamento, diárias e contratos
              passam por mascaramento automático de CPF (exibindo apenas os 6 dígitos centrais,
              como <code>***.456.789-**</code>), harmonizando publicidade dos gastos públicos e
              proteção da privacidade dos cidadãos e servidores. O tráfego é protegido por HTTPS e
              armazenado em banco de dados isolado por Câmara Municipal.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-extrabold text-civic-950">4. Direitos do Titular</h2>
            <p className="text-ink-muted">
              Nos termos do Art. 18 da LGPD, o titular pode solicitar confirmação da existência de
              tratamento, acesso, correção de dados incompletos ou inexatos e informações sobre
              compartilhamento diretamente ao Encarregado de Dados (DPO) da {name}.
            </p>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-civic-950">
              <ShieldCheck className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              5. Encarregado pelo Tratamento de Dados (DPO)
            </h2>
            <dl className="mt-3 space-y-1 text-xs text-ink-muted">
              <div>
                <dt className="inline font-bold text-ink">Nome: </dt>
                <dd className="inline">{dpoName}</dd>
              </div>
              <div>
                <dt className="inline font-bold text-ink">E-mail: </dt>
                <dd className="inline">{dpoEmail}</dd>
              </div>
              <div>
                <dt className="inline font-bold text-ink">Telefone: </dt>
                <dd className="inline">{dpoPhone}</dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap gap-3 border-t border-line pt-6 text-xs font-bold">
          <Link href="/politica-de-cookies" className="text-civic-800 hover:underline">
            Política de Cookies
          </Link>
          <span className="text-slate-300">•</span>
          <Link href="/termos-de-uso" className="text-civic-800 hover:underline">
            Termos de Uso
          </Link>
          <span className="text-slate-300">•</span>
          <Link href="/transparencia/lgpd" className="text-civic-800 hover:underline">
            Painel LGPD e Dados Abertos
          </Link>
        </div>
      </article>
    </div>
  );
}

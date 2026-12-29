import React from "react";
import { notFound } from "next/navigation";
import { HelpCircle } from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { formatSessionDayOfWeek } from "@/lib/format";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { FaqAccordionClient, type FaqItem } from "@/components/transparencia/FaqAccordionClient";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    notFound();
  }

  const cfg = chamber.regimentConfig;
  const sessionDay = formatSessionDayOfWeek(cfg?.sessionDayOfWeek);
  const sessionTime = cfg?.sessionStartTime ?? "19:00";
  const councilorsCount = cfg?.councilorsCount ?? 9;
  const ordinaryDays = cfg?.committeeDeadlineOrdinaryDays ?? 10;
  const urgencyDays = cfg?.committeeDeadlineUrgencyDays ?? 5;

  const faqItems: FaqItem[] = [
    {
      id: "como-nasce-lei",
      category: "Processo Legislativo",
      question: "Como um projeto de lei tramita até ser aprovado na Câmara?",
      answer: `Após ser protocolado na Secretaria Legislativa, o projeto é lido no Expediente e despachado pela Presidência às Comissões Permanentes competentes (começando pela Comissão de Legislação, Justiça e Redação Final). As comissões têm ${ordinaryDays} dias em regime ordinário (ou ${urgencyDays} dias em urgência) para emitir parecer. Só após os pareceres a matéria é liberada para a Ordem do Dia e votação nominal em Plenário.`,
      linkHref: "/transparencia/projetos",
      linkLabel: "Acompanhar projetos em tramitação",
    },
    {
      id: "trava-regimental",
      category: "Processo Legislativo",
      question: "Um projeto pode ir à votação sem parecer das comissões?",
      answer:
        "Não em regra geral. O sistema aplica trava regimental automática que impede a inclusão na Ordem do Dia enquanto houver parecer pendente de comissão obrigatória, salvo dispensa formal deliberada pelo Plenário com registro em trilha de auditoria.",
      linkHref: "/transparencia/comissoes",
      linkLabel: "Consultar pautas e pareceres das comissões",
    },
    {
      id: "quando-acontecem-sessoes",
      category: "Sessões ao Vivo",
      question: `Quando acontecem as sessões ordinárias da ${chamber.name}?`,
      answer: `As sessões ordinárias acontecem às ${sessionDay}, a partir das ${sessionTime}, na sede da Câmara (${chamber.address}), com entrada franca ao público. O quórum de deliberação exige maioria absoluta dos ${councilorsCount} vereadores.`,
      linkHref: "/painel-tv",
      linkLabel: "Abrir Painel TV do Plenário ao Vivo",
    },
    {
      id: "como-ver-voto-vereador",
      category: "Sessões ao Vivo",
      question: "Onde posso conferir como cada vereador votou e se compareceu à sessão?",
      answer:
        "Durante a sessão, o placar nominal aparece ao vivo no Painel TV. Assim que a ata oficial é finalizada, a lista nominal de presença e os votos individuais de cada parlamentar são publicados automaticamente na Dimensão 20 do Portal da Transparência.",
      linkHref: "/transparencia/votacoes",
      linkLabel: "Ver lista de votações nominais",
    },
    {
      id: "duodecimos-e-despesas",
      category: "Transparência PNTP",
      question: "Por que a receita da Câmara aparece como Duodécimos recebidos?",
      answer:
        "Diferentemente da Prefeitura, a Câmara Municipal não arrecada impostos. Seu financiamento ocorre por meio do repasse mensal constitucional (duodécimo) enviado pelo Poder Executivo até o dia 20 de cada mês. Todas as despesas empenhadas, liquidadas e pagas estão vinculadas à licitação, dispensa ou inexigibilidade de origem.",
      linkHref: "/transparencia/duodecimos",
      linkLabel: "Consultar duodécimos recebidos",
    },
    {
      id: "exportar-dados-abertos",
      category: "Transparência PNTP",
      question: "Preciso fazer cadastro ou login para baixar planilhas e relatórios?",
      answer:
        "Não. Conforme o critério essencial 1.1 do PNTP 2026, todas as consultas públicas são abertas sem login, exibidas diretamente em tabela HTML na tela e com exportação gratuita nos formatos CSV, XLSX, JSON e PDF pesquisável.",
      linkHref: "/transparencia",
      linkLabel: "Ir para o Portal da Transparência",
    },
    {
      id: "diferenca-esic-ouvidoria",
      category: "e-SIC / LAI",
      question: "Qual é a diferença entre o e-SIC e a Ouvidoria Legislativa?",
      answer:
        "O e-SIC (Serviço de Informação ao Cidadão, Lei nº 12.527/2011) serve para pedir acesso a documentos, registros ou dados públicos específicos, com prazo legal de resposta de até 20 dias (prorrogável por 10). Já a Ouvidoria Legislativa recebe sugestões, elogios, reclamações, solicitações de serviços ou denúncias — inclusive de forma anônima.",
      linkHref: "/transparencia/esic",
      linkLabel: "Abrir pedido no e-SIC",
    },
    {
      id: "denuncia-anonima-ouvidoria",
      category: "Ouvidoria",
      question: "Posso enviar uma denúncia anônima pela Ouvidoria?",
      answer: `Sim. A Ouvidoria Legislativa permite registrar manifestações anônimas sem exigir identificação pessoal, gerando um número de protocolo para acompanhamento online do andamento e da resposta oficial. Você também pode contatar ${
        chamber.ouvidoriaEmail || chamber.email
      }.`,
      linkHref: "/transparencia/ouvidoria",
      linkLabel: "Acessar Ouvidoria Legislativa",
    },
    {
      id: "lgpd-dpo-privacidade",
      category: "LGPD e Privacidade",
      question: "Como a Câmara protege dados pessoais (LGPD) publicados no portal?",
      answer: `O portal aplica mascaramento automático de CPF (exibindo apenas os 6 dígitos centrais) em folhas de pagamento e registros públicos, e mantém o Encarregado pelo Tratamento de Dados (DPO), ${chamber.dpoName} (${chamber.dpoEmail}), disponível para atender pedidos de titulares nos termos da Lei nº 13.709/2018.`,
      linkHref: "/politica-de-privacidade",
      linkLabel: "Ler Política de Privacidade completa",
    },
  ];

  return (
    <TransparencyShell
      currentSlug="faq"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Portal da Transparência", href: "/transparencia" },
        { label: "Perguntas Frequentes (FAQ)" },
      ]}
    >
      <section className="mb-6 rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-8">
        <Badge variant="diamond" dot>
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Atendimento ao Cidadão • PNTP 2026
        </Badge>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
          Perguntas Frequentes (FAQ) — {chamber.name}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted sm:text-base">
          Respostas rápidas sobre tramitação de projetos de lei, sessões ao vivo, consultas da
          Transparência, pedidos via e-SIC, Ouvidoria e proteção de dados pessoais (LGPD).
        </p>
      </section>

      <FaqAccordionClient items={faqItems} />
    </TransparencyShell>
  );
}

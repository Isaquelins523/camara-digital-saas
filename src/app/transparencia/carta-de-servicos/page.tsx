import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  ClipboardList,
  Clock,
  FileCheck2,
  FileSearch,
  Gavel,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Tv,
} from "lucide-react";
import { getCurrentChamber } from "@/lib/tenant";
import { formatSessionDayOfWeek } from "@/lib/format";
import { TransparencyShell } from "@/components/transparencia/TransparencyShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function CartaDeServicosPage() {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    notFound();
  }

  const cfg = chamber.regimentConfig;
  const sessionDay = formatSessionDayOfWeek(cfg?.sessionDayOfWeek);
  const sessionTime = cfg?.sessionStartTime ?? "19:00";
  const protocolHours = cfg?.protocolAdvanceHours ?? 48;
  const officeHours =
    chamber.officeHours ?? "Segunda a sexta-feira, em horário de expediente institucional";
  const esicContact = chamber.esicEmail || chamber.email;
  const ouvidoriaContact = chamber.ouvidoriaEmail || chamber.email;

  const services = [
    {
      title: "Protocolo Legislativo e Consulta de Tramitação",
      channel: "Presencial na Secretaria e Digital no Portal",
      deadline: `Protocolo com antecedência mínima de ${protocolHours}h da sessão ordinária`,
      audience: "Vereadores, Poder Executivo, entidades e cidadãos (iniciativa popular)",
      description:
        "Recebimento de proposições, ofícios, requerimentos e acompanhamento integral da tramitação, pareceres das comissões e textos oficiais sem login.",
      href: "/transparencia/projetos",
      cta: "Consultar Projetos de Lei",
      icon: Gavel,
    },
    {
      title: "Acesso às Sessões Plenárias (Presencial e ao Vivo)",
      channel: "Plenário da Câmara e Painel Eletrônico Online",
      deadline: `Sessões ordinárias às ${sessionDay}, às ${sessionTime} (pauta entregue ${
        cfg?.agendaDeliveryAdvanceHours ?? 24
      }h antes)`,
      audience: "Público em geral (entrada franca e transmissão aberta)",
      description:
        "Acompanhe presencialmente na sede do Poder Legislativo ou em tempo real pelo Painel TV online, com placar nominal de votação e cronômetro da tribuna.",
      href: "/painel-tv",
      cta: "Abrir Plenário ao Vivo",
      icon: Tv,
    },
    {
      title: "Pedido de Acesso à Informação (e-SIC — LAI)",
      channel: `Formulário digital 24h ou e-mail ${esicContact}`,
      deadline: "Resposta em até 20 dias corridos (prorrogável por mais 10 dias com justificativa)",
      audience: "Qualquer pessoa física ou jurídica (Lei nº 12.527/2011)",
      description:
        "Solicitação formal de documentos, relatórios ou informações públicas ainda não localizadas no portal, com protocolo digital e acompanhamento online.",
      href: "/transparencia/esic",
      cta: "Registrar Pedido no e-SIC",
      icon: FileSearch,
    },
    {
      title: "Ouvidoria Legislativa",
      channel: `Formulário digital 24h, presencial ou e-mail ${ouvidoriaContact}`,
      deadline: "Triagem e resposta em até 30 dias corridos (opção de sigilo/anonimato)",
      audience: "Cidadãos, servidores e representantes da sociedade civil",
      description:
        "Canal independente do e-SIC para envio de sugestões, elogios, reclamações, solicitações de serviços públicos ou denúncias relacionadas ao Legislativo.",
      href: "/transparencia/ouvidoria",
      cta: "Falar com a Ouvidoria",
      icon: MessageSquare,
    },
    {
      title: "Certidões, Atas Oficiais e Cópias de Leis",
      channel: "Download imediato em dados abertos ou solicitação na Secretaria",
      deadline: "Download digital imediato; certidões presenciais em até 5 dias úteis",
      audience: "Público em geral",
      description:
        "Consulta e exportação de atas publicadas automaticamente após cada sessão, lista nominal de presença, votações nominais, leis e atos infralegais.",
      href: "/transparencia/atas",
      cta: "Consultar Atas e Presenças",
      icon: ClipboardList,
    },
    {
      title: "Consulta de Contas Públicas, Contratos e Dados Abertos",
      channel: "Portal da Transparência 24h (CSV, XLSX, JSON e PDF)",
      deadline: "Disponibilidade imediata com atualização periódica monitorada (PNTP 2026)",
      audience: "Cidadãos, imprensa, pesquisadores e órgãos de controle",
      description:
        "Acesso sem login a duodécimos recebidos, despesas vinculadas a licitações, folha de pagamento, fiscais de contrato, RGF, patrimônio e frota.",
      href: "/transparencia",
      cta: "Explorar Portal da Transparência",
      icon: FileCheck2,
    },
  ];

  return (
    <TransparencyShell
      currentSlug="carta-de-servicos"
      breadcrumbs={[
        { label: "Início", href: "/" },
        { label: "Portal da Transparência", href: "/transparencia" },
        { label: "Carta de Serviços ao Usuário" },
      ]}
    >
      <section className="rounded-3xl border border-line bg-surface-elevated p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="green" dot>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Lei nº 13.460/2017 • Atendimento ao Cidadão
          </Badge>
          <Badge variant="navy">Acesso Gratuito e sem Login</Badge>
        </div>

        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
          Carta de Serviços ao Usuário — {chamber.name}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted sm:text-base">
          Conheça os serviços presenciais e digitais prestados pelo Poder Legislativo Municipal,
          os requisitos para solicitação, os prazos máximos de atendimento e os canais oficiais.
        </p>

        <div className="mt-6 grid gap-3 rounded-2xl border border-line bg-surface p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-legislative-700" aria-hidden="true" />
            <div>
              <p className="font-bold text-civic-950">Horário de Atendimento</p>
              <p className="mt-0.5 text-ink-muted">{officeHours}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
            <div>
              <p className="font-bold text-civic-950">Atendimento Presencial</p>
              <p className="mt-0.5 text-ink-muted">{chamber.address}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
            <div>
              <p className="font-bold text-civic-950">Telefone Oficial</p>
              <p className="mt-0.5 text-ink-muted">{chamber.phone}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-civic-700" aria-hidden="true" />
            <div>
              <p className="font-bold text-civic-950">E-mail Institucional</p>
              <p className="mt-0.5 break-all text-ink-muted">{chamber.email}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 grid gap-5 md:grid-cols-2" aria-label="Serviços ao usuário">
        {services.map((service) => {
          const Icon = service.icon;
          return (
            <Card key={service.title} className="flex flex-col justify-between hover:shadow-elevated">
              <CardHeader>
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-civic-50 text-civic-800 ring-1 ring-civic-200/80">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <CardTitle className="text-base">{service.title}</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {service.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <dl className="space-y-2 rounded-xl border border-line/80 bg-surface p-3.5 text-xs">
                  <div>
                    <dt className="font-bold text-civic-950">Canais de acesso</dt>
                    <dd className="text-ink-muted">{service.channel}</dd>
                  </div>
                  <div>
                    <dt className="font-bold text-civic-950">Prazo legal / atendimento</dt>
                    <dd className="text-ink-muted">{service.deadline}</dd>
                  </div>
                  <div>
                    <dt className="font-bold text-civic-950">Público-alvo</dt>
                    <dd className="text-ink-muted">{service.audience}</dd>
                  </div>
                </dl>

                <Link
                  href={service.href}
                  className="inline-flex min-h-[44px] w-full items-center justify-between rounded-xl bg-civic-900 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-civic-800"
                >
                  {service.cta}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="mt-8 rounded-2xl border border-line bg-surface-elevated p-6 shadow-card">
        <h2 className="text-base font-extrabold text-civic-950">
          Prioridades de Atendimento e Acessibilidade
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Nos termos da Lei nº 10.048/2000 e da Lei Brasileira de Inclusão (Lei nº 13.146/2015),
          pessoas com deficiência, idosos com idade igual ou superior a 60 anos, gestantes,
          lactantes, pessoas com crianças de colo e pessoas com transtorno do espectro autista têm
          atendimento prioritário garantido. No ambiente digital, este portal segue o padrão{" "}
          <strong>WCAG 2.1 AA</strong> com alto contraste, redimensionamento de fonte e navegação
          integral por teclado.
        </p>
      </section>
    </TransparencyShell>
  );
}

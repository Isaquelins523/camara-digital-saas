import fs from "fs";
import path from "path";
import { PrismaClient, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";

// Carrega .env local caso DATABASE_URL não tenha sido injetada pelo ambiente (ex.: execução via `npm run db:seed`)
if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

const prisma = new PrismaClient();

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function daysAgo(days: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

async function main() {
  console.log("🏛️  Iniciando seed da Câmara modelo: Angical do Piauí-PI...");

  const passwordHash = await bcrypt.hash("Camara@2026", 10);
  const pinHash = await bcrypt.hash("123456", 10);

  // ==========================================================================
  // 1. CÂMARA MUNICIPAL DE ANGICAL DO PIAUÍ-PI + REGIMENTO INTERNO CONFIGURÁVEL
  // ==========================================================================
  const chamber = await prisma.chamber.upsert({
    where: { slug: "angical-pi" },
    update: {
      name: "Câmara Municipal de Angical do Piauí",
      officialName: "Poder Legislativo do Município de Angical do Piauí - PI",
      isActive: true,
    },
    create: {
      slug: "angical-pi",
      name: "Câmara Municipal de Angical do Piauí",
      officialName: "Poder Legislativo do Município de Angical do Piauí - PI",
      cnpj: "01.612.567/0001-84",
      municipality: "Angical do Piauí",
      state: "PI",
      address: "Praça da Bandeira, nº 120, Centro — CEP 64410-000, Angical do Piauí - PI",
      phone: "(86) 3298-1142",
      email: "contato@camaraangical.pi.gov.br",
      websiteUrl: "https://camaraangical.pi.gov.br",
      radarUrl: "https://radardatransparencia.atricon.org.br/",
      primaryColor: "#0f2a4a",
      secondaryColor: "#047857",
      accentColor: "#b45309",
      youtubeChannelUrl: "https://www.youtube.com/@camaraangicalpi",
      dpoName: "Dra. Mariana Ferreira Lima",
      dpoEmail: "dpo@camaraangical.pi.gov.br",
      dpoPhone: "(86) 3298-1145",
      privacyPolicyUpdatedAt: daysAgo(15),
    },
  });

  const chamberId = chamber.id;

  await prisma.chamberRegimentConfig.upsert({
    where: { chamberId },
    update: {},
    create: {
      chamberId,
      councilorsCount: 9,
      maxCommitteesPerCouncilor: 2,
      presidentCanJoinCommittee: false,
      committeeAbsenceDismissalConsecutive: 3,
      committeeAbsenceDismissalIntercalated: 5,
      sessionDayOfWeek: 5, // Sexta-feira (RI Art. 130)
      sessionStartTime: "19:00",
      sessionMaxDurationMinutes: 180,
      minSessionsPerMonth: 4,
      pequenoExpedienteMinutes: 30,
      grandeExpedienteMinutes: 45,
      ordemDoDiaMinutes: 60,
      consideracoesFinaisMinutes: 45,
      legislativePeriodsJson: [
        { start: "02-01", end: "07-15", label: "1º Período Legislativo" },
        { start: "08-01", end: "12-20", label: "2º Período Legislativo" },
      ],
      protocolAdvanceHours: 48,
      agendaDeliveryAdvanceHours: 24,
      committeeDeadlineOrdinaryDays: 10,
      committeeDeadlineUrgencyDays: 5,
      committeeDeadlineSpecialDays: 20,
      committeeViewRequestDays: 3,
      committeeAvocationHours: 48,
      lomAmendmentIntersticeDays: 10,
      autographDeadlineBusinessDays: 10,
      sanctionVetoDeadlineBusinessDays: 15,
      vetoJudgmentDeadlineDays: 30,
      mayorAccountsDeadlineDays: 90,
      officialGazetteDeadlineDays: 10,
      duodecimoDueDay: 20,
      quorumOpeningNumerator: 1,
      quorumOpeningDenominator: 3,
      tribuneTimesJson: {
        retificacaoAtaMin: 3,
        questaoOrdemMin: 3,
        aparteMin: 3,
        requerimentoMin: 5,
        encaminhamentoMin: 5,
        grandeExpedienteMin: 5,
        consideracoesFinaisMin: 5,
        discussaoPlMin: 10,
        orcamentoContasCassacaoMin: 15,
        leaderBonusFraction: 0.3333,
      },
      plenaryLatitude: -5.8266,
      plenaryLongitude: -42.7397,
      plenaryRadiusMeters: 150,
      plenaryWifiCidrs: ["127.0.0.1/32", "::1/128", "192.168.10.0/24", "10.0.0.0/8"],
      qrRotationSeconds: 60,
    },
  });

  // ==========================================================================
  // 2. USUÁRIOS & RBAC (9 VEREADORES + 7 SERVIDORES/GESTORES)
  // ==========================================================================
  const staffDefs = [
    {
      email: "superadmin@camaraangical.pi.gov.br",
      name: "Administrador SaaS Plataforma",
      role: "SUPER_ADMIN" as const,
      cpfMasked: "***.101.202-**",
      phone: "(86) 99900-0001",
    },
    {
      email: "admin@camaraangical.pi.gov.br",
      name: "Carlos Eduardo Mendes",
      role: "CHAMBER_ADMIN" as const,
      cpfMasked: "***.202.303-**",
      phone: "(86) 99900-0002",
    },
    {
      email: "secretaria@camaraangical.pi.gov.br",
      name: "Ana Cláudia Ribeiro Santos",
      role: "LEGISLATIVE_SECRETARY" as const,
      cpfMasked: "***.303.404-**",
      phone: "(86) 99900-0003",
    },
    {
      email: "juridico@camaraangical.pi.gov.br",
      name: "Dr. Rafael Oliveira Costa",
      role: "LEGAL_COUNSEL" as const,
      cpfMasked: "***.404.505-**",
      phone: "(86) 99900-0004",
    },
    {
      email: "controle@camaraangical.pi.gov.br",
      name: "Dra. Mariana Ferreira Lima",
      role: "INTERNAL_CONTROL" as const,
      cpfMasked: "***.505.606-**",
      phone: "(86) 99900-0005",
    },
    {
      email: "transparencia@camaraangical.pi.gov.br",
      name: "Lucas Pereira Alves",
      role: "TRANSPARENCY_EDITOR" as const,
      cpfMasked: "***.606.707-**",
      phone: "(86) 99900-0006",
    },
    {
      email: "patrimonio@camaraangical.pi.gov.br",
      name: "Marcos Antônio Rocha",
      role: "ASSET_FLEET_MANAGER" as const,
      cpfMasked: "***.707.808-**",
      phone: "(86) 99900-0007",
    },
  ];

  const staffUsers: Record<string, { id: string; email: string }> = {};
  for (const s of staffDefs) {
    const u = await prisma.user.upsert({
      where: { chamberId_email: { chamberId, email: s.email } },
      update: { name: s.name, role: s.role, isActive: true },
      create: {
        chamberId,
        email: s.email,
        name: s.name,
        passwordHash,
        cpfMasked: s.cpfMasked,
        phone: s.phone,
        role: s.role,
      },
    });
    staffUsers[s.role] = { id: u.id, email: u.email };
  }

  // 9 Vereadores de Angical do Piauí-PI (Legislatura 2025-2028)
  const councilorDefs = [
    {
      key: "v1",
      email: "presidente@camaraangical.pi.gov.br",
      name: "Antônio José Barbosa Nogueira",
      parliamentaryName: "Ver. Antônio Barbosa",
      party: "MDB",
      role: "PRESIDENT" as const,
      boardRole: "PRESIDENT" as const,
      isPartyLeader: false,
      cpfMasked: "***.111.222-**",
      bio: "Presidente da Câmara Municipal de Angical do Piauí (Biênio 2025–2026). Agricultor e gestor público com atuação em infraestrutura rural.",
    },
    {
      key: "v2",
      email: "francisca.sousa@camaraangical.pi.gov.br",
      name: "Francisca das Chagas Sousa",
      parliamentaryName: "Ver. Francisca Sousa",
      party: "PT",
      role: "BOARD_MEMBER" as const,
      boardRole: "FIRST_VICE_PRESIDENT" as const,
      isPartyLeader: true,
      cpfMasked: "***.222.333-**",
      bio: "1ª Vice-Presidente da Mesa Diretora e Líder da Bancada. Professora da rede municipal com foco em educação inclusiva e saúde preventiva.",
    },
    {
      key: "v3",
      email: "joao.batista@camaraangical.pi.gov.br",
      name: "João Batista de Carvalho Neto",
      parliamentaryName: "Ver. João Batista",
      party: "PSD",
      role: "BOARD_MEMBER" as const,
      boardRole: "SECOND_VICE_PRESIDENT" as const,
      isPartyLeader: false,
      cpfMasked: "***.333.444-**",
      bio: "2º Vice-Presidente da Mesa Diretora. Empreendedor local voltado ao fortalecimento do comércio e agricultura familiar.",
    },
    {
      key: "v4",
      email: "maria.socorro@camaraangical.pi.gov.br",
      name: "Maria do Socorro Vieira Lima",
      parliamentaryName: "Ver. Socorro Vieira",
      party: "PP",
      role: "BOARD_MEMBER" as const,
      boardRole: "FIRST_SECRETARY" as const,
      isPartyLeader: true,
      cpfMasked: "***.444.555-**",
      bio: "1ª Secretária da Mesa Diretora e Líder partidária. Técnica em enfermagem com pautas voltadas à assistência social e transparência.",
    },
    {
      key: "v5",
      email: "raimundo.nonato@camaraangical.pi.gov.br",
      name: "Raimundo Nonato da Silva Filho",
      parliamentaryName: "Ver. Raimundo Filho",
      party: "MDB",
      role: "BOARD_MEMBER" as const,
      boardRole: "SECOND_SECRETARY" as const,
      isPartyLeader: false,
      cpfMasked: "***.555.666-**",
      bio: "2º Secretário da Mesa Diretora. Contador e defensor da responsabilidade fiscal e modernização administrativa.",
    },
    {
      key: "v6",
      email: "pedro.henrique@camaraangical.pi.gov.br",
      name: "Pedro Henrique Soares Leal",
      parliamentaryName: "Ver. Pedro Leal",
      party: "PSD",
      role: "COUNCILOR" as const,
      boardRole: "NONE" as const,
      isPartyLeader: false,
      cpfMasked: "***.666.777-**",
      bio: "Vereador em 2º mandato. Atua em obras públicas, mobilidade vicinal e incentivo ao esporte juvenil.",
    },
    {
      key: "v7",
      email: "ana.paula@camaraangical.pi.gov.br",
      name: "Ana Paula Rodrigues Teixeira",
      parliamentaryName: "Ver. Ana Paula Teixeira",
      party: "PT",
      role: "COUNCILOR" as const,
      boardRole: "NONE" as const,
      isPartyLeader: false,
      cpfMasked: "***.777.888-**",
      bio: "Vereadora e pedagoga. Defensora da merenda escolar da agricultura familiar e dos direitos das mulheres.",
    },
    {
      key: "v8",
      email: "jose.carlos@camaraangical.pi.gov.br",
      name: "José Carlos Moura Cavalcante",
      parliamentaryName: "Ver. Zé Carlos Moura",
      party: "REPUBLICANOS",
      role: "COUNCILOR" as const,
      boardRole: "NONE" as const,
      isPartyLeader: false,
      cpfMasked: "***.888.999-**",
      bio: "Vereador e produtor rural. Atua na comissão de obras, agroindústria e eletrificação rural.",
    },
    {
      key: "v9",
      email: "edson.farias@camaraangical.pi.gov.br",
      name: "Edson Luiz Farias de Araújo",
      parliamentaryName: "Ver. Edson Farias",
      party: "PP",
      role: "COUNCILOR" as const,
      boardRole: "NONE" as const,
      isPartyLeader: false,
      cpfMasked: "***.999.000-**",
      bio: "Vereador e servidor público licenciado. Especialista em orçamento participativo e controle social.",
    },
  ];

  const councilors: Record<string, { userId: string; profileId: string; name: string }> = {};
  for (const c of councilorDefs) {
    const user = await prisma.user.upsert({
      where: { chamberId_email: { chamberId, email: c.email } },
      update: { name: c.name, role: c.role, isActive: true },
      create: {
        chamberId,
        email: c.email,
        name: c.name,
        passwordHash,
        pinHash,
        cpfMasked: c.cpfMasked,
        role: c.role,
      },
    });

    const profile = await prisma.councilorProfile.upsert({
      where: { userId: user.id },
      update: {
        parliamentaryName: c.parliamentaryName,
        party: c.party,
        boardRole: c.boardRole,
        isPartyLeader: c.isPartyLeader,
        biography: c.bio,
      },
      create: {
        chamberId,
        userId: user.id,
        parliamentaryName: c.parliamentaryName,
        party: c.party,
        legislature: "2025-2028",
        boardRole: c.boardRole,
        isPartyLeader: c.isPartyLeader,
        biography: c.bio,
        emailPublic: c.email,
        mandateStart: new Date("2025-01-01T00:00:00Z"),
        mandateEnd: new Date("2028-12-31T23:59:59Z"),
      },
    });

    councilors[c.key] = { userId: user.id, profileId: profile.id, name: c.parliamentaryName };
  }

  // ==========================================================================
  // 3. AS 4 COMISSÕES PERMANENTES (3 MEMBROS CADA — RI Art. 40 §2º & Art. 44 §2º)
  // Presidente (v1) NÃO participa de nenhuma comissão; cada outro vereador <= 2 comissões.
  // ==========================================================================
  const committeeDefs = [
    {
      code: "CLJRF",
      name: "Comissão de Legislação, Justiça e Redação Final",
      description:
        "Manifesta-se obrigatoriamente em 1º lugar sobre constitucionalidade, legalidade, técnica legislativa e redação final de todas as proposições (RI Art. 57).",
      orderIndex: 1,
      isMandatoryFirst: true,
      members: [
        { key: "v2", role: "PRESIDENT" as const },
        { key: "v4", role: "RAPPORTEUR" as const },
        { key: "v9", role: "MEMBER" as const },
      ],
    },
    {
      code: "CFO",
      name: "Comissão de Finanças e Orçamento",
      description:
        "Opina sobre matéria financeira, orçamentária (PPA, LDO, LOA), tributária, subsídios e julgamento das contas do Poder Executivo (RI Art. 58).",
      orderIndex: 2,
      isMandatoryFirst: false,
      members: [
        { key: "v5", role: "PRESIDENT" as const },
        { key: "v9", role: "RAPPORTEUR" as const },
        { key: "v3", role: "MEMBER" as const },
      ],
    },
    {
      code: "COSPA",
      name: "Comissão de Obras, Serviços Públicos, Agroindústria, Comércio e Turismo",
      description:
        "Analisa proposições sobre obras municipais, estradas vicinais, serviços públicos, desenvolvimento rural, comércio e turismo (RI Art. 59).",
      orderIndex: 3,
      isMandatoryFirst: false,
      members: [
        { key: "v6", role: "PRESIDENT" as const },
        { key: "v8", role: "RAPPORTEUR" as const },
        { key: "v3", role: "MEMBER" as const },
      ],
    },
    {
      code: "CESAS",
      name: "Comissão de Educação, Saúde e Assistência Social",
      description:
        "Opina sobre políticas públicas municipais de educação, saúde, saneamento, cultura, esportes e assistência social (RI Art. 60).",
      orderIndex: 4,
      isMandatoryFirst: false,
      members: [
        { key: "v7", role: "PRESIDENT" as const },
        { key: "v2", role: "RAPPORTEUR" as const },
        { key: "v4", role: "MEMBER" as const },
      ],
    },
  ];

  const committees: Record<string, { id: string; code: string }> = {};
  for (const c of committeeDefs) {
    const committee = await prisma.committee.upsert({
      where: { chamberId_code: { chamberId, code: c.code } },
      update: { name: c.name, description: c.description, isMandatoryFirst: c.isMandatoryFirst },
      create: {
        chamberId,
        code: c.code,
        name: c.name,
        description: c.description,
        type: "PERMANENT",
        orderIndex: c.orderIndex,
        isMandatoryFirst: c.isMandatoryFirst,
      },
    });
    committees[c.code] = { id: committee.id, code: committee.code };

    for (const m of c.members) {
      await prisma.committeeMember.upsert({
        where: {
          committeeId_councilorId: {
            committeeId: committee.id,
            councilorId: councilors[m.key].profileId,
          },
        },
        update: { role: m.role, isActive: true },
        create: {
          chamberId,
          committeeId: committee.id,
          councilorId: councilors[m.key].profileId,
          role: m.role,
          startDate: new Date("2025-02-01T00:00:00Z"),
        },
      });
    }
  }

  // ==========================================================================
  // 4. PROPOSIÇÕES, TRAMITAÇÃO, PARECERES COM VOTOS INDIVIDUAIS E EMENDAS
  // ==========================================================================
  const pl001 = await prisma.proposition.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "PROT-2026-0001" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "PROT-2026-0001",
      number: 1,
      year: 2026,
      type: "PL_EXECUTIVE",
      origin: "EXECUTIVE",
      authorName: "Prefeitura Municipal de Angical do Piauí",
      summary:
        "Institui o Programa Municipal de Apoio à Agricultura Familiar e Aquisição Direta para a Merenda Escolar no Município de Angical do Piauí-PI.",
      fullText:
        "Art. 1º Fica instituído no Município de Angical do Piauí o Programa Municipal de Apoio à Agricultura Familiar, garantindo destinação mínima de 40% dos recursos da alimentação escolar à produção local.\nArt. 2º As despesas decorrentes desta Lei correrão por conta de dotações orçamentárias próprias.\nArt. 3º Esta Lei entra em vigor na data de sua publicação.",
      regime: "ORDINARY",
      quorumType: "SIMPLE_MAJORITY",
      requiredTurns: 2,
      completedTurns: 0,
      requiresCommitteeOpinion: true,
      status: "READY_FOR_AGENDA",
      protocolledAt: daysAgo(18),
      dispatchedAt: daysAgo(16),
      readInExpedientAt: daysAgo(14),
    },
  });

  const pl002 = await prisma.proposition.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "PROT-2026-0002" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "PROT-2026-0002",
      number: 2,
      year: 2026,
      type: "PL_LEGISLATIVE",
      origin: "LEGISLATIVE",
      authorCouncilorId: councilors.v7.profileId,
      authorName: councilors.v7.name,
      summary:
        "Dispõe sobre a criação do Selo Escola Acessível e a instalação de placas informativas em Braille nas repartições públicas municipais.",
      fullText:
        "Art. 1º Fica criado o Selo Escola Acessível no âmbito da rede municipal de ensino de Angical do Piauí.\nArt. 2º Os prédios públicos municipais deverão adotar sinalização tátil e em Braille de forma progressiva.",
      regime: "URGENCY_SIMPLE",
      quorumType: "SIMPLE_MAJORITY",
      requiredTurns: 1,
      completedTurns: 0,
      requiresCommitteeOpinion: true,
      status: "IN_COMMITTEES",
      protocolledAt: daysAgo(4),
      dispatchedAt: daysAgo(3),
      readInExpedientAt: daysAgo(2),
    },
  });

  const plc001 = await prisma.proposition.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "PROT-2026-0003" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "PROT-2026-0003",
      number: 1,
      year: 2026,
      type: "PLC",
      origin: "EXECUTIVE",
      authorName: "Prefeitura Municipal de Angical do Piauí",
      summary:
        "Altera dispositivos do Estatuto dos Servidores Públicos Municipais para adequar a licença-maternidade e licença-paternidade.",
      fullText:
        "Art. 1º A licença-maternidade das servidoras públicas municipais efetivas passa a ser de 180 (cento e oitenta) dias consecutivos.\nArt. 2º A licença-paternidade passa a ser de 20 (vinte) dias.",
      regime: "ORDINARY",
      quorumType: "ABSOLUTE_MAJORITY",
      requiredTurns: 2,
      completedTurns: 2,
      requiresCommitteeOpinion: true,
      status: "SANCTIONED",
      protocolledAt: daysAgo(45),
      dispatchedAt: daysAgo(43),
      readInExpedientAt: daysAgo(40),
      approvedAt: daysAgo(20),
      autographSentAt: daysAgo(18),
      sanctionDeadlineAt: daysAgo(3),
      sanctionedOrVetoedAt: daysAgo(10),
      lawNumber: "Lei Complementar nº 014/2026",
      publishedAt: daysAgo(8),
    },
  });

  const pl003 = await prisma.proposition.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "PROT-2026-0004" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "PROT-2026-0004",
      number: 3,
      year: 2026,
      type: "PL_EXECUTIVE",
      origin: "EXECUTIVE",
      authorName: "Prefeitura Municipal de Angical do Piauí",
      summary:
        "Dispõe sobre as Diretrizes Orçamentárias (LDO) para o exercício financeiro de 2027 e dá outras providências.",
      fullText:
        "Art. 1º Ficam estabelecidas, em cumprimento ao disposto no art. 165 §2º da Constituição Federal e na Lei Orgânica do Município, as diretrizes orçamentárias para 2027.",
      regime: "ORDINARY",
      quorumType: "SIMPLE_MAJORITY",
      requiredTurns: 2,
      completedTurns: 0,
      requiresCommitteeOpinion: true,
      status: "IN_COMMITTEES",
      protocolledAt: daysAgo(6),
      dispatchedAt: daysAgo(5),
      readInExpedientAt: daysAgo(4),
    },
  });

  const ind005 = await prisma.proposition.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "PROT-2026-0005" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "PROT-2026-0005",
      number: 5,
      year: 2026,
      type: "INDICACAO",
      origin: "LEGISLATIVE",
      authorCouncilorId: councilors.v6.profileId,
      authorName: councilors.v6.name,
      summary:
        "Indica ao Poder Executivo Municipal o patrolamento e recuperação da estrada vicinal da comunidade Baixa Grande.",
      fullText:
        "Indico à Mesa Diretora, na forma regimental (RI Art. 99), o envio de expediente ao Prefeito solicitando recuperação urgente da estrada vicinal da comunidade Baixa Grande.",
      regime: "ORDINARY",
      quorumType: "SIMPLE_MAJORITY",
      requiredTurns: 1,
      completedTurns: 0,
      requiresCommitteeOpinion: false,
      status: "READY_FOR_AGENDA",
      protocolledAt: daysAgo(3),
      dispatchedAt: daysAgo(2),
    },
  });

  const dl001 = await prisma.proposition.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "PROT-2026-0006" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "PROT-2026-0006",
      number: 1,
      year: 2026,
      type: "CONTAS_PREFEITO",
      origin: "TCE",
      authorName: "Comissão de Finanças e Orçamento (Parecer Prévio TCE-PI)",
      summary:
        "Projeto de Decreto Legislativo que aprecia o Parecer Prévio do TCE-PI sobre as Contas de Governo do Município referentes ao exercício de 2024.",
      fullText:
        "Art. 1º Ficam aprovadas, com ressalvas, nos termos do Parecer Prévio do Tribunal de Contas do Estado do Piauí, as Contas de Governo do exercício financeiro de 2024.",
      regime: "ORDINARY",
      quorumType: "TWO_THIRDS",
      requiredTurns: 1,
      completedTurns: 0,
      requiresCommitteeOpinion: true,
      status: "IN_AGENDA",
      protocolledAt: daysAgo(35),
      dispatchedAt: daysAgo(33),
      readInExpedientAt: daysAgo(30),
    },
  });

  // Movimentações de tramitação (idempotente por contagem)
  const existingMovements = await prisma.propositionMovement.count({ where: { chamberId } });
  if (existingMovements === 0) {
    await prisma.propositionMovement.createMany({
      data: [
        {
          chamberId,
          propositionId: pl001.id,
          fromStatus: null,
          toStatus: "PROTOCOLLED",
          stage: "Protocolo",
          description: "Recebido na Secretaria Legislativa com numeração PROT-2026-0001.",
          actorUserId: staffUsers.LEGISLATIVE_SECRETARY.id,
          createdAt: daysAgo(18),
        },
        {
          chamberId,
          propositionId: pl001.id,
          fromStatus: "PROTOCOLLED",
          toStatus: "IN_COMMITTEES",
          stage: "Despacho do Presidente",
          description: "Despachado pelo Presidente para análise da CLJRF e CFO (RI Art. 57–58).",
          actorUserId: councilors.v1.userId,
          createdAt: daysAgo(16),
        },
        {
          chamberId,
          propositionId: pl001.id,
          fromStatus: "IN_COMMITTEES",
          toStatus: "READY_FOR_AGENDA",
          stage: "Pareceres Concluídos",
          description: "Pareceres favoráveis da CLJRF e CFO concluídos; trava regimental liberada.",
          actorUserId: staffUsers.LEGISLATIVE_SECRETARY.id,
          createdAt: daysAgo(6),
        },
        {
          chamberId,
          propositionId: pl002.id,
          fromStatus: null,
          toStatus: "IN_COMMITTEES",
          stage: "Urgência Simples — Comissões",
          description: "Distribuído em regime de urgência (prazo de 5 dias) para CLJRF e CESAS.",
          actorUserId: councilors.v1.userId,
          createdAt: daysAgo(3),
        },
        {
          chamberId,
          propositionId: plc001.id,
          fromStatus: "APPROVED",
          toStatus: "SANCTIONED",
          stage: "Sanção e Promulgação",
          description: "Autógrafo enviado ao Executivo; sancionado como Lei Complementar nº 014/2026.",
          actorUserId: staffUsers.LEGISLATIVE_SECRETARY.id,
          createdAt: daysAgo(10),
        },
      ],
    });
  }

  // Pareceres das Comissões + Votos Individuais dos 3 Membros
  const revPl001Cljrf = await prisma.committeeReview.upsert({
    where: { propositionId_committeeId: { propositionId: pl001.id, committeeId: committees.CLJRF.id } },
    update: {},
    create: {
      chamberId,
      propositionId: pl001.id,
      committeeId: committees.CLJRF.id,
      rapporteurId: councilors.v4.profileId,
      assignedAt: daysAgo(16),
      deadlineAt: daysAgo(6),
      status: "CONCLUDED",
      opinionResult: "FAVORABLE",
      opinionText:
        "Parecer favorável pela constitucionalidade, juridicidade e boa técnica legislativa, observando a competência municipal prevista na Lei Orgânica.",
      concludedAt: daysAgo(8),
    },
  });

  for (const [key, justification] of [
    ["v2", "Acompanho integralmente a relatoria pela constitucionalidade da matéria."],
    ["v4", "Como relatora, voto favorável por atender integralmente o interesse local e a LOM."],
    ["v9", "Favorável. Projeto bem redigido e em consonância com a legislação federal do PNAE."],
  ] as const) {
    await prisma.committeeMemberVote.upsert({
      where: {
        reviewId_councilorId: {
          reviewId: revPl001Cljrf.id,
          councilorId: councilors[key].profileId,
        },
      },
      update: {},
      create: {
        chamberId,
        reviewId: revPl001Cljrf.id,
        councilorId: councilors[key].profileId,
        vote: "FAVORABLE",
        justification,
        votedAt: daysAgo(8),
      },
    });
  }

  const revPl001Cfo = await prisma.committeeReview.upsert({
    where: { propositionId_committeeId: { propositionId: pl001.id, committeeId: committees.CFO.id } },
    update: {},
    create: {
      chamberId,
      propositionId: pl001.id,
      committeeId: committees.CFO.id,
      rapporteurId: councilors.v9.profileId,
      assignedAt: daysAgo(16),
      deadlineAt: daysAgo(6),
      status: "CONCLUDED",
      opinionResult: "FAVORABLE_WITH_AMENDMENT",
      opinionText:
        "Parecer favorável quanto à adequação orçamentária e financeira, com emenda modificativa para transparência trimestral das compras.",
      concludedAt: daysAgo(6),
    },
  });

  for (const [key, vote, justification] of [
    ["v5", "FAVORABLE_WITH_AMENDMENT", "Aprovo com emenda de prestação de contas trimestral."],
    ["v9", "FAVORABLE_WITH_AMENDMENT", "Relatoria favorável com emenda aditiva de transparência."],
    ["v3", "FAVORABLE", "Favorável ao impacto positivo na economia rural do município."],
  ] as const) {
    await prisma.committeeMemberVote.upsert({
      where: {
        reviewId_councilorId: {
          reviewId: revPl001Cfo.id,
          councilorId: councilors[key].profileId,
        },
      },
      update: {},
      create: {
        chamberId,
        reviewId: revPl001Cfo.id,
        councilorId: councilors[key].profileId,
        vote,
        justification,
        votedAt: daysAgo(6),
      },
    });
  }

  // PL 002/2026: CLJRF concluída, CESAS pendente (demonstra Trava Regimental!)
  const revPl002Cljrf = await prisma.committeeReview.upsert({
    where: { propositionId_committeeId: { propositionId: pl002.id, committeeId: committees.CLJRF.id } },
    update: {},
    create: {
      chamberId,
      propositionId: pl002.id,
      committeeId: committees.CLJRF.id,
      rapporteurId: councilors.v4.profileId,
      assignedAt: daysAgo(3),
      deadlineAt: daysFromNow(2),
      status: "CONCLUDED",
      opinionResult: "FAVORABLE",
      opinionText: "Constitucional e alinhado à Lei Brasileira de Inclusão.",
      concludedAt: daysAgo(1),
    },
  });

  await prisma.committeeMemberVote.upsert({
    where: {
      reviewId_councilorId: { reviewId: revPl002Cljrf.id, councilorId: councilors.v4.profileId },
    },
    update: {},
    create: {
      chamberId,
      reviewId: revPl002Cljrf.id,
      councilorId: councilors.v4.profileId,
      vote: "FAVORABLE",
      justification: "Relatoria favorável pela legalidade e relevância social.",
      votedAt: daysAgo(1),
    },
  });

  await prisma.committeeReview.upsert({
    where: { propositionId_committeeId: { propositionId: pl002.id, committeeId: committees.CESAS.id } },
    update: {},
    create: {
      chamberId,
      propositionId: pl002.id,
      committeeId: committees.CESAS.id,
      rapporteurId: councilors.v2.profileId,
      assignedAt: daysAgo(3),
      deadlineAt: daysFromNow(2),
      status: "IN_ANALYSIS",
    },
  });

  // PL 003/2026 (LDO — prazo especial 20 dias)
  await prisma.committeeReview.upsert({
    where: { propositionId_committeeId: { propositionId: pl003.id, committeeId: committees.CFO.id } },
    update: {},
    create: {
      chamberId,
      propositionId: pl003.id,
      committeeId: committees.CFO.id,
      rapporteurId: councilors.v9.profileId,
      assignedAt: daysAgo(5),
      deadlineAt: daysFromNow(15),
      status: "IN_ANALYSIS",
    },
  });

  // DL 001/2026 (Contas TCE-PI — parecer concluído CFO)
  await prisma.committeeReview.upsert({
    where: { propositionId_committeeId: { propositionId: dl001.id, committeeId: committees.CFO.id } },
    update: {},
    create: {
      chamberId,
      propositionId: dl001.id,
      committeeId: committees.CFO.id,
      rapporteurId: councilors.v5.profileId,
      assignedAt: daysAgo(30),
      deadlineAt: daysAgo(10),
      status: "CONCLUDED",
      opinionResult: "FAVORABLE",
      opinionText: "Acompanha o Parecer Prévio do TCE-PI pela aprovação com ressalvas.",
      concludedAt: daysAgo(12),
    },
  });

  // Emenda vinculada ao PL 001/2026
  await prisma.amendment.upsert({
    where: { propositionId_number: { propositionId: pl001.id, number: 1 } },
    update: {},
    create: {
      chamberId,
      propositionId: pl001.id,
      number: 1,
      type: "ADDITIVE",
      authorCouncilorId: councilors.v9.profileId,
      summary: "Acrescenta parágrafo único ao art. 1º exigindo publicação trimestral dos agricultores fornecedores no Portal da Transparência.",
      text: "Parágrafo único. A relação das aquisições diretas da agricultura familiar deverá ser publicada trimestralmente em formato aberto.",
      status: "IN_COMMITTEE",
    },
  });

  // ==========================================================================
  // 5. SESSÕES LEGISLATIVAS, PRESENÇAS, VOTAÇÃO NOMINAL E ATA PUBLICADA
  // ==========================================================================
  const session001 = await prisma.legislativeSession.upsert({
    where: {
      chamberId_type_number_year: { chamberId, type: "ORDINARY", number: 1, year: 2026 },
    },
    update: {},
    create: {
      chamberId,
      number: 1,
      year: 2026,
      type: "ORDINARY",
      title: "1ª Sessão Ordinária do 1º Período Legislativo de 2026",
      scheduledAt: daysAgo(20),
      startedAt: daysAgo(20),
      endedAt: daysAgo(20),
      status: "CLOSED",
      currentPhase: "CONSIDERACOES_FINAIS",
      tvMode: "IDLE",
      attendanceOpen: false,
      youtubeStreamUrl: "https://www.youtube.com/watch?v=angical-sessao-001-2026",
      agendaDeliveredAt: daysAgo(21),
    },
  });

  // Presença dos 9 vereadores na Sessão 001 (8 presentes + 1 falta justificada)
  for (const key of ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9"] as const) {
    const isJustified = key === "v8";
    await prisma.sessionAttendance.upsert({
      where: {
        sessionId_councilorId: {
          sessionId: session001.id,
          councilorId: councilors[key].profileId,
        },
      },
      update: {},
      create: {
        chamberId,
        sessionId: session001.id,
        councilorId: councilors[key].profileId,
        status: isJustified ? "JUSTIFIED_ABSENCE" : "PRESENT",
        checkinMethod: isJustified ? "BOARD_CONTINGENCY" : "PWA_FULL_VERIFIED",
        latitude: isJustified ? null : -5.8266,
        longitude: isJustified ? null : -42.7397,
        distanceMeters: isJustified ? null : 12.4,
        gpsValid: !isJustified,
        ipAddress: isJustified ? null : "192.168.10.25",
        wifiValid: !isJustified,
        qrTokenUsed: isJustified ? null : "ANGICAL-QR-001",
        qrValid: !isJustified,
        justification: isJustified ? "Atestado médico protocolado na Secretaria Legislativa." : null,
        checkedInAt: isJustified ? null : daysAgo(20),
        recordedByUserId: isJustified ? staffUsers.LEGISLATIVE_SECRETARY.id : null,
      },
    });
  }

  // Item de pauta votado na Sessão 001 (PLC 001/2026 — Maioria Absoluta — Aprovado 7x1)
  const existingAgenda1 = await prisma.sessionAgendaItem.findFirst({
    where: { chamberId, sessionId: session001.id, propositionId: plc001.id },
  });

  const agendaItem001 =
    existingAgenda1 ??
    (await prisma.sessionAgendaItem.create({
      data: {
        chamberId,
        sessionId: session001.id,
        propositionId: plc001.id,
        orderIndex: 1,
        turnNumber: 2,
        discussionType: "SECOND_DISCUSSION",
        quorumType: "ABSOLUTE_MAJORITY",
        votingStatus: "PROCLAIMED",
        result: "APPROVED",
        yesCount: 7,
        noCount: 1,
        abstainCount: 0,
        absentCount: 1,
        impededCount: 0,
        presidentVoted: true, // Maioria Absoluta: Presidente vota (RI Art. 33)
        votingOpenedAt: daysAgo(20),
        votingClosedAt: daysAgo(20),
        proclaimedAt: daysAgo(20),
      },
    }));

  const votesSession1: Array<readonly [string, "YES" | "NO"]> = [
    ["v1", "YES"],
    ["v2", "YES"],
    ["v3", "YES"],
    ["v4", "YES"],
    ["v5", "YES"],
    ["v6", "NO"],
    ["v7", "YES"],
    ["v9", "YES"],
  ];

  for (const [key, choice] of votesSession1) {
    await prisma.plenaryVote.upsert({
      where: {
        agendaItemId_councilorId: {
          agendaItemId: agendaItem001.id,
          councilorId: councilors[key].profileId,
        },
      },
      update: {},
      create: {
        chamberId,
        agendaItemId: agendaItem001.id,
        councilorId: councilors[key].profileId,
        vote: choice,
        isPresidentCastingVote: false,
        castVia: "PWA",
        ipAddress: "192.168.10.25",
        receiptHash: sha256(`${agendaItem001.id}:${councilors[key].profileId}:${choice}`),
        votedAt: daysAgo(20),
      },
    });
  }

  await prisma.sessionMinutes.upsert({
    where: { sessionId: session001.id },
    update: {},
    create: {
      chamberId,
      sessionId: session001.id,
      minutesNumber: 1,
      year: 2026,
      autoGeneratedContent:
        "ATA DA 1ª SESSÃO ORDINÁRIA DE 2026 — CÂMARA MUNICIPAL DE ANGICAL DO PIAUÍ-PI. Presentes 8 (oito) vereadores e 1 (uma) ausência justificada (Ver. Zé Carlos Moura). Na Ordem do Dia, foi aprovado em 2º turno por maioria absoluta (7 votos SIM e 1 voto NÃO) o Projeto de Lei Complementar nº 001/2026.",
      editedContent:
        "ATA DA 1ª SESSÃO ORDINÁRIA DE 2026 — CÂMARA MUNICIPAL DE ANGICAL DO PIAUÍ-PI. Aos dezenove horas, havendo quórum regimental (8/9 vereadores presentes), o Sr. Presidente Ver. Antônio Barbosa declarou aberta a sessão. Aprovado em 2ª discussão e votação nominal o PLC nº 001/2026 (7 SIM, 1 NÃO, 1 ausente justificado). Publicada automaticamente na Dimensão 20 do Portal da Transparência.",
      status: "FINALIZED_PUBLISHED",
      publishedAt: daysAgo(19),
      finalizedByUserId: staffUsers.LEGISLATIVE_SECRETARY.id,
    },
  });

  // Próxima Sessão Ordinária agendada (Sexta-feira 19:00)
  const session002 = await prisma.legislativeSession.upsert({
    where: {
      chamberId_type_number_year: { chamberId, type: "ORDINARY", number: 2, year: 2026 },
    },
    update: {},
    create: {
      chamberId,
      number: 2,
      year: 2026,
      type: "ORDINARY",
      title: "2ª Sessão Ordinária do 1º Período Legislativo de 2026",
      scheduledAt: daysFromNow(3),
      status: "SCHEDULED",
      currentPhase: "PEQUENO_EXPEDIENTE",
      tvMode: "QUORUM",
      attendanceOpen: false,
      qrSecret: "ANGICAL-SESSION-002-SECRET",
      agendaDeliveredAt: daysAgo(1),
    },
  });

  const existingAgenda2 = await prisma.sessionAgendaItem.count({
    where: { chamberId, sessionId: session002.id },
  });
  if (existingAgenda2 === 0) {
    await prisma.sessionAgendaItem.createMany({
      data: [
        {
          chamberId,
          sessionId: session002.id,
          propositionId: pl001.id,
          orderIndex: 1,
          turnNumber: 1,
          discussionType: "FIRST_DISCUSSION",
          quorumType: "SIMPLE_MAJORITY",
          votingStatus: "PENDING",
        },
        {
          chamberId,
          sessionId: session002.id,
          propositionId: ind005.id,
          orderIndex: 2,
          turnNumber: 1,
          discussionType: "SINGLE_DISCUSSION",
          quorumType: "SIMPLE_MAJORITY",
          votingStatus: "PENDING",
        },
        {
          chamberId,
          sessionId: session002.id,
          propositionId: dl001.id,
          orderIndex: 3,
          turnNumber: 1,
          discussionType: "SINGLE_DISCUSSION",
          quorumType: "TWO_THIRDS",
          votingStatus: "PENDING",
        },
      ],
    });
  }

  // ==========================================================================
  // 6. CATÁLOGO PNTP 2026 (7 ESSENCIAIS + DIMENSÕES 1–15 + TODA DIMENSÃO 20)
  // ==========================================================================
  const pntpDefs = [
    // 7 ESSENCIAIS DA CÂMARA (BLOQUEAR QUALQUER FALHA!)
    {
      code: "1.1",
      dimension: 1,
      dimensionName: "Informações Prioritárias",
      title: "Sítio oficial e Portal da Transparência próprios acessíveis sem login",
      level: "ESSENTIAL" as const,
      routeSlug: "/transparencia",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Transparência / TI",
      daysOld: 2,
      alertStatus: "GREEN" as const,
    },
    {
      code: "1.2",
      dimension: 1,
      dimensionName: "Informações Prioritárias",
      title: "Acesso à Transparência em destaque no 1º nível do sítio",
      level: "ESSENTIAL" as const,
      routeSlug: "/",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Transparência / TI",
      daysOld: 2,
      alertStatus: "GREEN" as const,
    },
    {
      code: "3.1",
      dimension: 3,
      dimensionName: "Receita (Duodécimos)",
      title: "Duodécimos e repasses recebidos (previsão vs. realizado mensal)",
      level: "ESSENTIAL" as const,
      routeSlug: "/transparencia/duodecimos",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Contabilidade / Tesouraria",
      daysOld: 5,
      alertStatus: "GREEN" as const,
    },
    {
      code: "4.1",
      dimension: 4,
      dimensionName: "Despesa",
      title: "Despesas detalhadas (empenhos, liquidações e pagamentos)",
      level: "ESSENTIAL" as const,
      routeSlug: "/transparencia/despesas",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Contabilidade / Tesouraria",
      daysOld: 4,
      alertStatus: "GREEN" as const,
    },
    {
      code: "4.2",
      dimension: 4,
      dimensionName: "Despesa",
      title: "Classificação orçamentária completa das despesas",
      level: "ESSENTIAL" as const,
      routeSlug: "/transparencia/despesas",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Contabilidade / Tesouraria",
      daysOld: 4,
      alertStatus: "GREEN" as const,
    },
    {
      code: "4.3",
      dimension: 4,
      dimensionName: "Despesa",
      title: "Vínculo direto de cada empenho à licitação, dispensa ou inexigibilidade",
      level: "ESSENTIAL" as const,
      routeSlug: "/transparencia/despesas",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Licitações / Contabilidade",
      daysOld: 4,
      alertStatus: "GREEN" as const,
    },
    {
      code: "11.5",
      dimension: 11,
      dimensionName: "Planejamento e Prestação de Contas",
      title: "Relatório de Gestão Fiscal (RGF) quadrimestral/semestral",
      level: "ESSENTIAL" as const,
      routeSlug: "/transparencia/rgf",
      slaDays: 120,
      allowsNonOccurrence: false,
      ownerRole: "INTERNAL_CONTROL" as const,
      ownerSector: "Controle Interno / Contabilidade",
      daysOld: 18,
      alertStatus: "GREEN" as const,
    },
    // DEMAIS DIMENSÕES 1–15
    {
      code: "1.4",
      dimension: 1,
      dimensionName: "Informações Prioritárias",
      title: "Busca Global no Portal (insensível a acentos, maiúsculas e plural)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/busca",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Transparência / TI",
      daysOld: 1,
      alertStatus: "GREEN" as const,
    },
    {
      code: "2.9",
      dimension: 2,
      dimensionName: "Informações Institucionais",
      title: "Link direto para o Radar da Transparência Pública (Atricon)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia",
      slaDays: 365,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Transparência",
      daysOld: 10,
      alertStatus: "GREEN" as const,
    },
    {
      code: "5.1",
      dimension: 5,
      dimensionName: "Diárias",
      title: "Relação nominal de diárias e passagens concedidas",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/diarias",
      slaDays: 30,
      allowsNonOccurrence: true,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Secretaria Administrativa",
      daysOld: 22,
      alertStatus: "YELLOW" as const,
    },
    {
      code: "6.1",
      dimension: 6,
      dimensionName: "Recursos Humanos",
      title: "Folha de pagamento (Vereadores, Efetivos, Comissionados, Estagiários)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/pessoal",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Recursos Humanos",
      daysOld: 8,
      alertStatus: "GREEN" as const,
    },
    {
      code: "8.1",
      dimension: 8,
      dimensionName: "Licitações",
      title: "Licitações, Dispensas e Inexigibilidades com editais e resultados",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/licitacoes",
      slaDays: 30,
      allowsNonOccurrence: true,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Comissão de Contratação",
      daysOld: 9,
      alertStatus: "GREEN" as const,
    },
    {
      code: "8.6",
      dimension: 8,
      dimensionName: "Licitações",
      title: "Plano de Contratações Anual (PCA) — vedada não ocorrência quando há contratos",
      level: "RECOMMENDED" as const,
      routeSlug: "/transparencia/pca",
      slaDays: 365,
      allowsNonOccurrence: false,
      ownerRole: "INTERNAL_CONTROL" as const,
      ownerSector: "Planejamento / Controle Interno",
      daysOld: 45,
      alertStatus: "GREEN" as const,
    },
    {
      code: "9.3",
      dimension: 9,
      dimensionName: "Contratos",
      title: "Lista dedicada de Fiscais de Contrato designados",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/fiscais-contratos",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Gestão de Contratos",
      daysOld: 7,
      alertStatus: "GREEN" as const,
    },
    {
      code: "9.4",
      dimension: 9,
      dimensionName: "Contratos",
      title: "Ordem Cronológica de Pagamentos das obrigações contratuais",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/ordem-cronologica",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Tesouraria",
      daysOld: 27,
      alertStatus: "ORANGE" as const,
    },
    {
      code: "12.1",
      dimension: 12,
      dimensionName: "SIC / e-SIC",
      title: "Serviço de Informação ao Cidadão (e-SIC) separado da Ouvidoria",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/esic",
      slaDays: 365,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "e-SIC / LAI",
      daysOld: 10,
      alertStatus: "GREEN" as const,
    },
    {
      code: "13.1",
      dimension: 13,
      dimensionName: "Acessibilidade",
      title: "Conformidade WCAG 2.1 AA, Alto Contraste, A-/A/A+, Mapa do Site e VLibras",
      level: "MANDATORY" as const,
      routeSlug: "/mapa-do-site",
      slaDays: 365,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Transparência / TI",
      daysOld: 1,
      alertStatus: "GREEN" as const,
    },
    {
      code: "14.1",
      dimension: 14,
      dimensionName: "Ouvidoria",
      title: "Ouvidoria Legislativa com protocolo independente do e-SIC",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/ouvidoria",
      slaDays: 365,
      allowsNonOccurrence: false,
      ownerRole: "TRANSPARENCY_EDITOR" as const,
      ownerSector: "Ouvidoria",
      daysOld: 10,
      alertStatus: "GREEN" as const,
    },
    {
      code: "15.1",
      dimension: 15,
      dimensionName: "LGPD e Governo Digital",
      title: "Encarregado (DPO), Política de Privacidade, Dados Abertos e Pesquisa",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/lgpd",
      slaDays: 365,
      allowsNonOccurrence: false,
      ownerRole: "INTERNAL_CONTROL" as const,
      ownerSector: "Controle Interno / DPO",
      daysOld: 15,
      alertStatus: "GREEN" as const,
    },
    // DIMENSÃO 20 — ATIVIDADES FINALÍSTICAS DO LEGISLATIVO (ALIMENTAÇÃO AUTOMÁTICA)
    {
      code: "20.1",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Relação de Vereadores (foto, partido, biografia, Mesa Diretora e comissões)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/vereadores",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 3,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.2",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Leis, Lei Orgânica, Regimento Interno, Resoluções e Decretos Legislativos",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/leis",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 8,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.3",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Projetos de lei e tramitação completa (com pareceres e votos de comissão)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/projetos",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 2,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.4",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Pauta das Sessões do Plenário (Ordem do Dia)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/pautas",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 1,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.5",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Pauta e pareceres das Comissões Permanentes",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/comissoes",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 1,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.6",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Atas das Sessões e Lista de Presença dos Vereadores",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/atas",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 19,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.7",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Lista de Votações Nominais em Plenário",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/votacoes",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 19,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.8",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Julgamento das Contas do Prefeito (Parecer TCE-PI + Decreto Legislativo)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/contas-prefeito",
      slaDays: 365,
      allowsNonOccurrence: true,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 12,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.9",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Transmissão ao vivo e arquivo das Sessões Legislativas",
      level: "RECOMMENDED" as const,
      routeSlug: "/transparencia/transmissoes",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Comunicação / Plenário",
      daysOld: 19,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.10",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Cotas parlamentares / verba indenizatória (ou Declaração Formal)",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/cotas-parlamentares",
      slaDays: 30,
      allowsNonOccurrence: true,
      ownerRole: "INTERNAL_CONTROL" as const,
      ownerSector: "Controle Interno",
      daysOld: 6,
      alertStatus: "GREEN" as const,
    },
    {
      code: "20.11",
      dimension: 20,
      dimensionName: "Atividades Finalísticas do Legislativo",
      title: "Relatório automático de atividades parlamentares por vereador",
      level: "MANDATORY" as const,
      routeSlug: "/transparencia/atividades-parlamentares",
      slaDays: 30,
      allowsNonOccurrence: false,
      ownerRole: "LEGISLATIVE_SECRETARY" as const,
      ownerSector: "Secretaria Legislativa",
      daysOld: 3,
      alertStatus: "GREEN" as const,
    },
  ];

  const criteriaMap: Record<string, string> = {};
  for (const item of pntpDefs) {
    const lastRealUpdatedAt = daysAgo(item.daysOld);
    const nextDueAt = new Date(lastRealUpdatedAt.getTime() + item.slaDays * 24 * 60 * 60 * 1000);
    const crit = await prisma.pntpCriterion.upsert({
      where: { chamberId_code: { chamberId, code: item.code } },
      update: {
        title: item.title,
        level: item.level,
        routeSlug: item.routeSlug,
        alertStatus: item.alertStatus,
      },
      create: {
        chamberId,
        code: item.code,
        dimension: item.dimension,
        dimensionName: item.dimensionName,
        title: item.title,
        level: item.level,
        routeSlug: item.routeSlug,
        slaDays: item.slaDays,
        allowsNonOccurrence: item.allowsNonOccurrence,
        ownerRole: item.ownerRole,
        ownerSector: item.ownerSector,
        lastRealUpdatedAt,
        nextDueAt,
        alertStatus: item.alertStatus,
        isCompliant: true,
      },
    });
    criteriaMap[item.code] = crit.id;
  }

  // Declaração Formal de Não Ocorrência dedicada (PNTP 20.10 — separada das tabelas ativas!)
  await prisma.nonOccurrenceDeclaration.upsert({
    where: {
      chamberId_criterionCode_referencePeriod: {
        chamberId,
        criterionCode: "20.10",
        referencePeriod: "2026-04",
      },
    },
    update: {},
    create: {
      chamberId,
      criterionId: criteriaMap["20.10"],
      criterionCode: "20.10",
      referencePeriod: "2026-04",
      year: 2026,
      justification:
        "Declaramos formalmente que a Câmara Municipal de Angical do Piauí-PI não instituiu nem pagou verba indenizatória ou cota para exercício da atividade parlamentar (CEAP) na competência atual.",
      declaredByUserId: staffUsers.INTERNAL_CONTROL.id,
      declaredAt: daysAgo(6),
      documentHash: sha256(`${chamberId}:20.10:2026-04`),
    },
  });

  // Alertas iniciais do Motor Unificado
  const existingAlerts = await prisma.pntpAlertNotification.count({ where: { chamberId } });
  if (existingAlerts === 0) {
    await prisma.pntpAlertNotification.createMany({
      data: [
        {
          chamberId,
          sourceType: "PNTP_CRITERION",
          sourceId: criteriaMap["9.4"],
          severity: "ORANGE",
          title: "Prazo PNTP 9.4 (Ordem Cronológica) vence em 3 dias",
          message:
            "A tabela de Ordem Cronológica de Pagamentos está há 27 dias sem atualização real. Atualize antes do limite de 30 dias.",
          channel: "PANEL",
          recipientRole: "TRANSPARENCY_EDITOR",
          escalatedToInternalControl: true,
        },
        {
          chamberId,
          sourceType: "COMMITTEE_DEADLINE",
          sourceId: pl002.id,
          severity: "YELLOW",
          title: "Prazo de Urgência na CESAS — PL nº 002/2026 (48h restantes)",
          message:
            "O parecer da Comissão de Educação, Saúde e Assistência Social (CESAS) sobre o PL 002/2026 vence em 2 dias (regime de urgência — 5 dias).",
          channel: "PANEL",
          recipientRole: "COUNCILOR",
          escalatedToInternalControl: false,
        },
      ],
    });
  }

  // ==========================================================================
  // 7. RECEITAS DE DUODÉCIMO (3.1), LICITAÇÕES (8.1), CONTRATOS (9.3), DESPESAS (4.1–4.3 / 9.4)
  //    Série Histórica 2023–2026 (PNTP Item 3)
  // ==========================================================================
  const duodecimoRows = [
    // Série histórica anual consolidada (mês 12 representando competência anual histórica) + mensal 2026
    { year: 2023, month: 12, expected: "98000.00", received: "98000.00", doc: "TED-2023-12" },
    { year: 2024, month: 12, expected: "106500.00", received: "106500.00", doc: "TED-2024-12" },
    { year: 2025, month: 12, expected: "114200.00", received: "114200.00", doc: "TED-2025-12" },
    { year: 2026, month: 1, expected: "121500.00", received: "121500.00", doc: "TED-2026-01" },
    { year: 2026, month: 2, expected: "121500.00", received: "121500.00", doc: "TED-2026-02" },
    { year: 2026, month: 3, expected: "121500.00", received: "121500.00", doc: "TED-2026-03" },
    { year: 2026, month: 4, expected: "121500.00", received: "121500.00", doc: "TED-2026-04" },
  ];

  for (const row of duodecimoRows) {
    const expectedDate = new Date(Date.UTC(row.year, row.month - 1, 20));
    const receivedDate = new Date(Date.UTC(row.year, row.month - 1, 19));
    await prisma.duodecimoRevenue.upsert({
      where: { chamberId_year_month: { chamberId, year: row.year, month: row.month } },
      update: {},
      create: {
        chamberId,
        year: row.year,
        month: row.month,
        expectedAmount: new Prisma.Decimal(row.expected),
        receivedAmount: new Prisma.Decimal(row.received),
        expectedDate,
        receivedDate,
        transferDocument: row.doc,
        notes: "Repasse constitucional de duodécimo recebido dentro do prazo do art. 90 da LOM (até dia 20).",
      },
    });
  }

  // Licitações & Contratos (com Fiscais de Contrato — PNTP 9.3)
  const procComb = await prisma.procurement.upsert({
    where: { chamberId_processNumber_year: { chamberId, processNumber: "PE-001/2026", year: 2026 } },
    update: {},
    create: {
      chamberId,
      year: 2026,
      processNumber: "PE-001/2026",
      modality: "PREGAO_ELETRONICO",
      object: "Aquisição parcelada de combustíveis (gasolina comum e diesel S10) para a frota oficial da Câmara Municipal.",
      estimatedValue: new Prisma.Decimal("54000.00"),
      awardedValue: new Prisma.Decimal("49800.00"),
      winnerName: "Auto Posto Angicalense Ltda",
      winnerDocumentMasked: "12.345.678/0001-90",
      status: "HOMOLOGATED",
      publishedAt: new Date("2026-01-10T10:00:00Z"),
      homologatedAt: new Date("2026-01-28T15:00:00Z"),
    },
  });

  const procTi = await prisma.procurement.upsert({
    where: { chamberId_processNumber_year: { chamberId, processNumber: "DL-002/2026", year: 2026 } },
    update: {},
    create: {
      chamberId,
      year: 2026,
      processNumber: "DL-002/2026",
      modality: "DISPENSA",
      object: "Locação de sistema integrado de processo legislativo digital, votação eletrônica e portal da transparência PNTP 2026.",
      estimatedValue: new Prisma.Decimal("36000.00"),
      awardedValue: new Prisma.Decimal("34800.00"),
      winnerName: "Piauí GovTech Soluções Digitais Ltda",
      winnerDocumentMasked: "34.567.890/0001-12",
      status: "HOMOLOGATED",
      publishedAt: new Date("2026-01-15T10:00:00Z"),
      homologatedAt: new Date("2026-01-22T14:00:00Z"),
    },
  });

  const procContab = await prisma.procurement.upsert({
    where: { chamberId_processNumber_year: { chamberId, processNumber: "IN-001/2025", year: 2025 } },
    update: {},
    create: {
      chamberId,
      year: 2025,
      processNumber: "IN-001/2025",
      modality: "INEXIGIBILIDADE",
      object: "Assessoria técnica contábil especializada em contabilidade pública legislativa e prestações de contas junto ao TCE-PI.",
      estimatedValue: new Prisma.Decimal("60000.00"),
      awardedValue: new Prisma.Decimal("57600.00"),
      winnerName: "ContabPública Consultoria S/S",
      winnerDocumentMasked: "23.456.789/0001-45",
      status: "CONCLUDED",
      publishedAt: new Date("2025-01-08T10:00:00Z"),
      homologatedAt: new Date("2025-01-16T11:00:00Z"),
    },
  });

  const procExp = await prisma.procurement.upsert({
    where: { chamberId_processNumber_year: { chamberId, processNumber: "PE-003/2026", year: 2026 } },
    update: {},
    create: {
      chamberId,
      year: 2026,
      processNumber: "PE-003/2026",
      modality: "PREGAO_ELETRONICO",
      object: "Fornecimento de material de expediente, suprimentos de informática e limpeza para a sede da Câmara.",
      estimatedValue: new Prisma.Decimal("28500.00"),
      awardedValue: new Prisma.Decimal("25900.00"),
      winnerName: "Distribuidora Médio Parnaíba EIRELI",
      winnerDocumentMasked: "45.678.901/0001-33",
      status: "HOMOLOGATED",
      publishedAt: new Date("2026-02-05T09:00:00Z"),
      homologatedAt: new Date("2026-02-20T16:00:00Z"),
    },
  });

  const ctComb = await prisma.contract.upsert({
    where: { chamberId_contractNumber_year: { chamberId, contractNumber: "CT-001/2026", year: 2026 } },
    update: {},
    create: {
      chamberId,
      procurementId: procComb.id,
      year: 2026,
      contractNumber: "CT-001/2026",
      supplierName: "Auto Posto Angicalense Ltda",
      supplierDocumentMasked: "12.345.678/0001-90",
      object: "Fornecimento contínuo de combustíveis para os veículos oficiais da Câmara.",
      totalValue: new Prisma.Decimal("49800.00"),
      startDate: new Date("2026-02-01T00:00:00Z"),
      endDate: new Date("2026-12-31T23:59:59Z"),
      status: "ACTIVE",
      fiscalName: "Marcos Antônio Rocha",
      fiscalRole: "Gestor de Patrimônio e Frota",
      fiscalAppointmentAct: "Portaria nº 012/2026",
    },
  });

  const ctTi = await prisma.contract.upsert({
    where: { chamberId_contractNumber_year: { chamberId, contractNumber: "CT-002/2026", year: 2026 } },
    update: {},
    create: {
      chamberId,
      procurementId: procTi.id,
      year: 2026,
      contractNumber: "CT-002/2026",
      supplierName: "Piauí GovTech Soluções Digitais Ltda",
      supplierDocumentMasked: "34.567.890/0001-12",
      object: "Licenciamento SaaS do Sistema Legislativo Integrado e Portal da Transparência PNTP.",
      totalValue: new Prisma.Decimal("34800.00"),
      startDate: new Date("2026-01-25T00:00:00Z"),
      endDate: new Date("2026-12-31T23:59:59Z"),
      status: "ACTIVE",
      fiscalName: "Lucas Pereira Alves",
      fiscalRole: "Gestor de Transparência",
      fiscalAppointmentAct: "Portaria nº 015/2026",
    },
  });

  const ctExp = await prisma.contract.upsert({
    where: { chamberId_contractNumber_year: { chamberId, contractNumber: "CT-003/2026", year: 2026 } },
    update: {},
    create: {
      chamberId,
      procurementId: procExp.id,
      year: 2026,
      contractNumber: "CT-003/2026",
      supplierName: "Distribuidora Médio Parnaíba EIRELI",
      supplierDocumentMasked: "45.678.901/0001-33",
      object: "Fornecimento sob demanda de material de expediente e informática.",
      totalValue: new Prisma.Decimal("25900.00"),
      startDate: new Date("2026-02-24T00:00:00Z"),
      endDate: new Date("2026-12-31T23:59:59Z"),
      status: "ACTIVE",
      fiscalName: "Ana Cláudia Ribeiro Santos",
      fiscalRole: "Secretária Legislativa",
      fiscalAppointmentAct: "Portaria nº 019/2026",
    },
  });

  const ctContab = await prisma.contract.upsert({
    where: { chamberId_contractNumber_year: { chamberId, contractNumber: "CT-004/2025", year: 2025 } },
    update: {},
    create: {
      chamberId,
      procurementId: procContab.id,
      year: 2025,
      contractNumber: "CT-004/2025",
      supplierName: "ContabPública Consultoria S/S",
      supplierDocumentMasked: "23.456.789/0001-45",
      object: "Assessoria contábil e prestação de contas eletrônica TCE-PI.",
      totalValue: new Prisma.Decimal("57600.00"),
      startDate: new Date("2025-01-20T00:00:00Z"),
      endDate: new Date("2025-12-31T23:59:59Z"),
      status: "EXPIRED",
      fiscalName: "Dra. Mariana Ferreira Lima",
      fiscalRole: "Controladora Interna",
      fiscalAppointmentAct: "Portaria nº 004/2025",
    },
  });

  // Despesas vinculadas às Licitações (Essenciais 4.1, 4.2, 4.3 + Ordem Cronológica 9.4)
  const expenseRows = [
    {
      year: 2023,
      month: 11,
      empenho: "EMP-2023-084",
      creditor: "ContabPública Consultoria S/S",
      doc: "23.456.789/0001-45",
      element: "3.3.90.35.00 - Serviços de Consultoria",
      desc: "Consultoria contábil legislativa competência 11/2023.",
      amount: "4500.00",
      order: 1,
      procId: procContab.id,
      ctId: ctContab.id,
    },
    {
      year: 2024,
      month: 10,
      empenho: "EMP-2024-091",
      creditor: "Auto Posto Angicalense Ltda",
      doc: "12.345.678/0001-90",
      element: "3.3.90.30.01 - Combustíveis e Lubrificantes Automotivos",
      desc: "Abastecimento da frota oficial da Câmara — competência 10/2024.",
      amount: "3120.50",
      order: 2,
      procId: procComb.id,
      ctId: ctComb.id,
    },
    {
      year: 2025,
      month: 11,
      empenho: "EMP-2025-102",
      creditor: "ContabPública Consultoria S/S",
      doc: "23.456.789/0001-45",
      element: "3.3.90.35.00 - Serviços de Consultoria",
      desc: "Assessoria contábil e elaboração de RGF — competência 11/2025.",
      amount: "4800.00",
      order: 3,
      procId: procContab.id,
      ctId: ctContab.id,
    },
    {
      year: 2026,
      month: 2,
      empenho: "EMP-2026-011",
      creditor: "Piauí GovTech Soluções Digitais Ltda",
      doc: "34.567.890/0001-12",
      element: "3.3.90.40.00 - Serviços de Tecnologia da Informação",
      desc: "Mensalidade do Sistema Legislativo Integrado e Portal PNTP — 02/2026.",
      amount: "2900.00",
      order: 1,
      procId: procTi.id,
      ctId: ctTi.id,
    },
    {
      year: 2026,
      month: 3,
      empenho: "EMP-2026-024",
      creditor: "Auto Posto Angicalense Ltda",
      doc: "12.345.678/0001-90",
      element: "3.3.90.30.01 - Combustíveis e Lubrificantes Automotivos",
      desc: "Abastecimentos da frota oficial da Câmara — competência 03/2026.",
      amount: "3485.90",
      order: 2,
      procId: procComb.id,
      ctId: ctComb.id,
    },
    {
      year: 2026,
      month: 3,
      empenho: "EMP-2026-029",
      creditor: "Distribuidora Médio Parnaíba EIRELI",
      doc: "45.678.901/0001-33",
      element: "3.3.90.30.16 - Material de Expediente",
      desc: "Papel A4, toners e material administrativo da Secretaria Legislativa.",
      amount: "1890.00",
      order: 3,
      procId: procExp.id,
      ctId: ctExp.id,
    },
  ];

  for (const e of expenseRows) {
    const dt = new Date(Date.UTC(e.year, e.month - 1, 10));
    await prisma.expense.upsert({
      where: { chamberId_empenhoNumber_year: { chamberId, empenhoNumber: e.empenho, year: e.year } },
      update: {},
      create: {
        chamberId,
        year: e.year,
        month: e.month,
        empenhoNumber: e.empenho,
        empenhoDate: dt,
        creditorName: e.creditor,
        creditorDocumentMasked: e.doc,
        budgetFunction: "01 - Legislativa",
        budgetSubfunction: "031 - Ação Legislativa",
        budgetProgram: "0001 - Processo Legislativo e Fiscalização",
        budgetAction: "2001 - Manutenção das Atividades da Câmara Municipal",
        expenseElement: e.element,
        fundingSource: "15000000 - Recursos Não Vinculados de Impostos (Duodécimo)",
        description: e.desc,
        empenhadoAmount: new Prisma.Decimal(e.amount),
        liquidadoAmount: new Prisma.Decimal(e.amount),
        pagoAmount: new Prisma.Decimal(e.amount),
        liquidationDate: new Date(Date.UTC(e.year, e.month - 1, 15)),
        paymentDate: new Date(Date.UTC(e.year, e.month - 1, 22)),
        chronologicalOrder: e.order,
        procurementId: e.procId,
        contractId: e.ctId,
        status: "PAGO",
      },
    });
  }

  // RGF (Essencial 11.5) — Série histórica 2023–2026 + Balanço + PCA (8.6)
  const fiscalRows = [
    {
      type: "RGF" as const,
      year: 2023,
      periodLabel: "2º Semestre/2023",
      title: "Relatório de Gestão Fiscal — 2º Semestre de 2023",
      summary: "Despesa Total com Pessoal do Legislativo dentro do limite prudencial da LRF (3,42% da RCL).",
      personnel: "682400.00",
      rclPct: "3.42",
      publishedAt: new Date("2024-01-25T12:00:00Z"),
    },
    {
      type: "RGF" as const,
      year: 2024,
      periodLabel: "2º Semestre/2024",
      title: "Relatório de Gestão Fiscal — 2º Semestre de 2024",
      summary: "Despesa Total com Pessoal do Legislativo em conformidade com a LRF (3,58% da RCL — limite legal 6%).",
      personnel: "734100.00",
      rclPct: "3.58",
      publishedAt: new Date("2025-01-24T12:00:00Z"),
    },
    {
      type: "RGF" as const,
      year: 2025,
      periodLabel: "2º Semestre/2025",
      title: "Relatório de Gestão Fiscal — 2º Semestre de 2025",
      summary: "Cumprimento integral da LRF e art. 29-A da CF/88 (3,61% da RCL).",
      personnel: "789500.00",
      rclPct: "3.61",
      publishedAt: new Date("2026-01-26T12:00:00Z"),
    },
    {
      type: "RGF" as const,
      year: 2026,
      periodLabel: "1º Quadrimestre/2026",
      title: "Relatório de Gestão Fiscal — 1º Quadrimestre de 2026",
      summary: "Demonstrativo atualizado de Despesa com Pessoal da Câmara Municipal de Angical do Piauí-PI (3,54% da RCL).",
      personnel: "802000.00",
      rclPct: "3.54",
      publishedAt: daysAgo(18),
    },
    {
      type: "PCA" as const,
      year: 2026,
      periodLabel: "Anual 2026",
      title: "Plano de Contratações Anual (PCA) — Exercício 2026",
      summary: "Planejamento consolidado de contratações de combustíveis, TI, expediente e serviços técnicos da Câmara.",
      personnel: null,
      rclPct: null,
      publishedAt: new Date("2026-01-05T10:00:00Z"),
    },
    {
      type: "BALANCO_ANUAL" as const,
      year: 2025,
      periodLabel: "Exercício 2025",
      title: "Balanço Orçamentário, Financeiro e Patrimonial — 2025",
      summary: "Prestação de contas anual da Câmara Municipal enviada ao TCE-PI.",
      personnel: null,
      rclPct: null,
      publishedAt: new Date("2026-02-28T10:00:00Z"),
    },
  ];

  for (const fr of fiscalRows) {
    await prisma.fiscalReport.upsert({
      where: {
        chamberId_type_year_periodLabel: {
          chamberId,
          type: fr.type,
          year: fr.year,
          periodLabel: fr.periodLabel,
        },
      },
      update: {},
      create: {
        chamberId,
        type: fr.type,
        year: fr.year,
        periodLabel: fr.periodLabel,
        title: fr.title,
        summary: fr.summary,
        totalPersonnelExpense: fr.personnel ? new Prisma.Decimal(fr.personnel) : null,
        netCurrentRevenuePercent: fr.rclPct ? new Prisma.Decimal(fr.rclPct) : null,
        publishedAt: fr.publishedAt,
      },
    });
  }

  // Pessoal (Dim. 6) & Diárias (Dim. 5)
  const existingPayroll = await prisma.staffPayroll.count({ where: { chamberId } });
  if (existingPayroll === 0) {
    await prisma.staffPayroll.createMany({
      data: [
        {
          chamberId,
          year: 2026,
          month: 3,
          employeeName: "Antônio José Barbosa Nogueira",
          cpfMasked: "***.111.222-**",
          roleTitle: "Vereador — Presidente da Câmara",
          bondType: "VEREADOR",
          department: "Mesa Diretora",
          grossSalary: new Prisma.Decimal("6800.00"),
          deductions: new Prisma.Decimal("1420.30"),
          netSalary: new Prisma.Decimal("5379.70"),
        },
        {
          chamberId,
          year: 2026,
          month: 3,
          employeeName: "Francisca das Chagas Sousa",
          cpfMasked: "***.222.333-**",
          roleTitle: "Vereadora — 1ª Vice-Presidente",
          bondType: "VEREADOR",
          department: "Plenário",
          grossSalary: new Prisma.Decimal("5500.00"),
          deductions: new Prisma.Decimal("1040.15"),
          netSalary: new Prisma.Decimal("4459.85"),
        },
        {
          chamberId,
          year: 2026,
          month: 3,
          employeeName: "Ana Cláudia Ribeiro Santos",
          cpfMasked: "***.303.404-**",
          roleTitle: "Secretária Legislativa",
          bondType: "EFETIVO",
          department: "Secretaria Legislativa",
          grossSalary: new Prisma.Decimal("3400.00"),
          deductions: new Prisma.Decimal("412.00"),
          netSalary: new Prisma.Decimal("2988.00"),
        },
        {
          chamberId,
          year: 2026,
          month: 3,
          employeeName: "Gabriel Almeida Silva",
          cpfMasked: "***.812.913-**",
          roleTitle: "Estagiário de Direito Legislativo",
          bondType: "ESTAGIARIO",
          department: "Procuradoria Jurídica",
          grossSalary: new Prisma.Decimal("1200.00"),
          deductions: new Prisma.Decimal("0.00"),
          netSalary: new Prisma.Decimal("1200.00"),
        },
      ],
    });
  }

  const existingAllowances = await prisma.dailyAllowance.count({ where: { chamberId } });
  if (existingAllowances === 0) {
    await prisma.dailyAllowance.createMany({
      data: [
        {
          chamberId,
          year: 2026,
          month: 3,
          beneficiaryName: "Antônio José Barbosa Nogueira",
          roleTitle: "Presidente da Câmara",
          destination: "Teresina - PI (TCE-PI / AVEP)",
          purpose: "Participação em encontro técnico do PNTP 2026 no Tribunal de Contas do Estado do Piauí.",
          departureDate: new Date("2026-03-12T07:00:00Z"),
          returnDate: new Date("2026-03-13T18:00:00Z"),
          daysCount: 2,
          amount: new Prisma.Decimal("700.00"),
          grantActNumber: "Portaria nº 021/2026",
        },
      ],
    });
  }

  // Atos Legislativos (Dim. 20.2 & 20.8)
  const acts = [
    {
      type: "LEI_ORGANICA" as const,
      number: "001",
      year: 2012,
      title: "Lei Orgânica do Município de Angical do Piauí",
      summary: "Lei fundamental do Município promulgada em 10 de fevereiro de 2012.",
      fullText: "Texto consolidado da Lei Orgânica do Município de Angical do Piauí-PI (10/02/2012).",
      publishedAt: new Date("2012-02-10T00:00:00Z"),
      propositionId: null,
    },
    {
      type: "REGIMENTO_INTERNO" as const,
      number: "003",
      year: 2012,
      title: "Resolução nº 03/2012 — Regimento Interno da Câmara Municipal",
      summary: "Regimento Interno atualizado pelas Emendas nº 001/2017 e nº 002/2017.",
      fullText: "Regula o funcionamento das sessões, comissões permanentes, processo legislativo e quóruns da Câmara Municipal de Angical do Piauí.",
      publishedAt: new Date("2012-06-15T00:00:00Z"),
      propositionId: null,
    },
    {
      type: "LEI_COMPLEMENTAR" as const,
      number: "014",
      year: 2026,
      title: "Lei Complementar nº 014/2026 — Licença-Maternidade e Paternidade",
      summary: "Amplia licenças parentais dos servidores efetivos de Angical do Piauí.",
      fullText: plc001.fullText,
      publishedAt: daysAgo(8),
      propositionId: plc001.id,
    },
    {
      type: "JULGAMENTO_CONTAS" as const,
      number: "002",
      year: 2025,
      title: "Decreto Legislativo nº 002/2025 — Julgamento das Contas de Governo 2023",
      summary: "Aprova o Parecer Prévio do TCE-PI referente às contas do exercício de 2023.",
      fullText: "Art. 1º Ficam aprovadas as Contas de Governo referentes ao exercício de 2023 conforme Parecer Prévio do TCE-PI.",
      publishedAt: new Date("2025-11-14T00:00:00Z"),
      propositionId: null,
    },
  ];

  for (const act of acts) {
    await prisma.legislativeAct.upsert({
      where: {
        chamberId_type_number_year: { chamberId, type: act.type, number: act.number, year: act.year },
      },
      update: {},
      create: { chamberId, ...act },
    });
  }

  // e-SIC (Dim. 12) e Ouvidoria (Dim. 14) — ESTRITAMENTE SEPARADOS!
  await prisma.esicRequest.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "ESIC-2026-0001" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "ESIC-2026-0001",
      requesterName: "Francisco das Chagas Melo",
      requesterEmail: "francisco.melo@cidadao.org",
      requesterCpfMasked: "***.321.654-**",
      subject: "Cópia digital do contrato de combustíveis vigente",
      description: "Solicito via LAI (Lei 12.527/2011) a íntegra do contrato CT-001/2026 e o nome do fiscal designado.",
      status: "ANSWERED",
      responseText: "Atendido integralmente. O contrato CT-001/2026 e a Portaria nº 012/2026 (fiscal Marcos Antônio Rocha) estão disponíveis em formato aberto no Portal.",
      dueDate: daysAgo(2),
      respondedAt: daysAgo(5),
    },
  });

  await prisma.ombudsmanManifestation.upsert({
    where: { chamberId_protocolNumber: { chamberId, protocolNumber: "OUV-2026-0001" } },
    update: {},
    create: {
      chamberId,
      protocolNumber: "OUV-2026-0001",
      type: "SUGESTAO",
      isAnonymous: false,
      citizenName: "Helena Maria Costa",
      citizenEmail: "helena.costa@cidadao.org",
      subject: "Transmissão com legenda automática das sessões",
      description: "Sugiro disponibilizar links diretos das transmissões das sessões ordinárias logo na página inicial.",
      status: "RESPONDED",
      responseText: "Agradecemos a contribuição! A aba de transmissões (Dimensão 20.9) foi destacada no novo Portal da Transparência.",
      respondedAt: daysAgo(3),
    },
  });

  const existingSurveys = await prisma.satisfactionSurvey.count({ where: { chamberId } });
  if (existingSurveys === 0) {
    await prisma.satisfactionSurvey.createMany({
      data: [
        { chamberId, year: 2026, rating: 5, easeOfUse: 5, dataQuality: 5, comment: "Portal claro e fácil de consultar no celular." },
        { chamberId, year: 2026, rating: 5, easeOfUse: 4, dataQuality: 5, comment: "Ótimo acompanhar os votos de cada vereador." },
        { chamberId, year: 2026, rating: 4, easeOfUse: 4, dataQuality: 5, comment: "Dados abertos muito bem organizados." },
      ],
    });
  }

  // ==========================================================================
  // 8. PATRIMÔNIO DA CÂMARA (8 BENS + QR CODE + TRB + INVENTÁRIO)
  // ==========================================================================
  const assetDefs = [
    {
      tombamento: "CMAP-0001",
      name: "Prédio Sede da Câmara Municipal de Angical do Piauí",
      category: "IMOVEL" as const,
      assetType: "IMOVEL" as const,
      sector: "Sede Institucional",
      responsible: "Antônio José Barbosa Nogueira",
      acqDate: "2010-05-10",
      acqValue: "450000.00",
      usefulLife: 600,
      residual: "90000.00",
      bookValue: "354000.00",
      condition: "BOM" as const,
    },
    {
      tombamento: "CMAP-0042",
      name: "Smart TV LED 65\" 4K — Painel Eletrônico do Plenário",
      category: "AUDIOVISUAL" as const,
      assetType: "MOVEL" as const,
      sector: "Plenário",
      responsible: "Ana Cláudia Ribeiro Santos",
      acqDate: "2025-03-15",
      acqValue: "4290.00",
      usefulLife: 60,
      residual: "429.00",
      bookValue: "3450.00",
      condition: "OTIMO" as const,
    },
    {
      tombamento: "CMAP-0043",
      name: "Kit 9 Smartphones Android 128GB (Votação Eletrônica PWA)",
      category: "INFORMATICA" as const,
      assetType: "MOVEL" as const,
      sector: "Plenário / Mesa Diretora",
      responsible: "Marcos Antônio Rocha",
      acqDate: "2026-01-20",
      acqValue: "8550.00",
      usefulLife: 48,
      residual: "855.00",
      bookValue: "8069.06",
      condition: "OTIMO" as const,
    },
    {
      tombamento: "CMAP-0044",
      name: "Notebook Dell Latitude 15\" — Secretaria Legislativa",
      category: "INFORMATICA" as const,
      assetType: "MOVEL" as const,
      sector: "Secretaria Legislativa",
      responsible: "Ana Cláudia Ribeiro Santos",
      acqDate: "2024-06-10",
      acqValue: "4800.00",
      usefulLife: 60,
      residual: "480.00",
      bookValue: "3216.00",
      condition: "BOM" as const,
    },
    {
      tombamento: "CMAP-0045",
      name: "Sistema de Sonorização com 10 Microfones Gooseneck",
      category: "AUDIOVISUAL" as const,
      assetType: "MOVEL" as const,
      sector: "Plenário",
      responsible: "Marcos Antônio Rocha",
      acqDate: "2023-08-01",
      acqValue: "9600.00",
      usefulLife: 120,
      residual: "960.00",
      bookValue: "7296.00",
      condition: "BOM" as const,
    },
    {
      tombamento: "CMAP-0046",
      name: "Ar-Condicionado Split Inverter 36.000 BTUs — Plenário",
      category: "EQUIPAMENTO" as const,
      assetType: "MOVEL" as const,
      sector: "Plenário",
      responsible: "Marcos Antônio Rocha",
      acqDate: "2024-02-14",
      acqValue: "6200.00",
      usefulLife: 120,
      residual: "620.00",
      bookValue: "4991.00",
      condition: "BOM" as const,
    },
    {
      tombamento: "CMAP-0047",
      name: "Mesa Plenária em Madeira Maciça (9 lugares + Mesa Diretora)",
      category: "MOBILIARIO" as const,
      assetType: "MOVEL" as const,
      sector: "Plenário",
      responsible: "Antônio José Barbosa Nogueira",
      acqDate: "2022-04-10",
      acqValue: "14500.00",
      usefulLife: 120,
      residual: "1450.00",
      bookValue: "9280.00",
      condition: "BOM" as const,
    },
    {
      tombamento: "CMAP-0048",
      name: "Veículo Oficial Chevrolet Onix Plus 1.0 Turbo (Placa PIU-4A26)",
      category: "VEICULO" as const,
      assetType: "MOVEL" as const,
      sector: "Presidência / Frota",
      responsible: "Marcos Antônio Rocha",
      acqDate: "2024-03-01",
      acqValue: "98900.00",
      usefulLife: 60,
      residual: "19780.00",
      bookValue: "65933.33",
      condition: "OTIMO" as const,
    },
  ];

  const assetsMap: Record<string, string> = {};
  for (const a of assetDefs) {
    const asset = await prisma.asset.upsert({
      where: { chamberId_tombamentoNumber: { chamberId, tombamentoNumber: a.tombamento } },
      update: {},
      create: {
        chamberId,
        tombamentoNumber: a.tombamento,
        qrCodeToken: `QR-${chamber.slug.toUpperCase()}-${a.tombamento}`,
        name: a.name,
        category: a.category,
        assetType: a.assetType,
        sector: a.sector,
        responsibleName: a.responsible,
        acquisitionDate: new Date(`${a.acqDate}T00:00:00Z`),
        acquisitionValue: new Prisma.Decimal(a.acqValue),
        usefulLifeMonths: a.usefulLife,
        residualValue: new Prisma.Decimal(a.residual),
        currentBookValue: new Prisma.Decimal(a.bookValue),
        condition: a.condition,
        isPublic: true,
      },
    });
    assetsMap[a.tombamento] = asset.id;
  }

  await prisma.assetTransfer.upsert({
    where: { chamberId_trbNumber: { chamberId, trbNumber: "TRB-2026-001" } },
    update: {},
    create: {
      chamberId,
      assetId: assetsMap["CMAP-0043"],
      trbNumber: "TRB-2026-001",
      fromSector: "Almoxarifado",
      toSector: "Plenário / Mesa Diretora",
      fromResponsible: "Marcos Antônio Rocha",
      toResponsible: "Ana Cláudia Ribeiro Santos",
      reason: "Entrega institucional dos 9 smartphones para votação nominal em Plenário.",
      transferredAt: daysAgo(40),
      recordedByUserId: staffUsers.ASSET_FLEET_MANAGER.id,
    },
  });

  const existingCampaign = await prisma.inventoryCampaign.findFirst({
    where: { chamberId, year: 2026 },
  });
  if (!existingCampaign) {
    const campaign = await prisma.inventoryCampaign.create({
      data: {
        chamberId,
        year: 2026,
        title: "Inventário Patrimonial Anual — Exercício 2026",
        status: "OPEN",
        startedAt: daysAgo(10),
        responsibleUserId: staffUsers.ASSET_FLEET_MANAGER.id,
      },
    });

    await prisma.inventoryCheckItem.createMany({
      data: [
        {
          chamberId,
          campaignId: campaign.id,
          assetId: assetsMap["CMAP-0042"],
          found: true,
          observedCondition: "OTIMO",
          notes: "Conferido via QR Code no Plenário.",
          checkedByUserId: staffUsers.ASSET_FLEET_MANAGER.id,
        },
        {
          chamberId,
          campaignId: campaign.id,
          assetId: assetsMap["CMAP-0043"],
          found: true,
          observedCondition: "OTIMO",
          notes: "Todos os 9 aparelhos com etiqueta patrimonial íntegra.",
          checkedByUserId: staffUsers.ASSET_FLEET_MANAGER.id,
        },
      ],
    });
  }

  // ==========================================================================
  // 9. FROTA & COMBUSTÍVEL (2 VEÍCULOS, 2 MOTORISTAS, 5 ABASTECIMENTOS + ALERTA)
  // ==========================================================================
  const vehicle1 = await prisma.vehicle.upsert({
    where: { chamberId_plate: { chamberId, plate: "PIU-4A26" } },
    update: {},
    create: {
      chamberId,
      plate: "PIU-4A26",
      brand: "Chevrolet",
      model: "Onix Plus LT 1.0 Turbo",
      year: 2024,
      fuelType: "FLEX",
      tankCapacityLiters: 44,
      expectedMinKmPerLiter: 10.5,
      expectedMaxKmPerLiter: 16.5,
      currentOdometerKm: 28640,
      monthlyQuotaLiters: 260,
      department: "Presidência / Gabinete",
      status: "ACTIVE",
      isPublic: true,
    },
  });

  const vehicle2 = await prisma.vehicle.upsert({
    where: { chamberId_plate: { chamberId, plate: "PIA-9B18" } },
    update: {},
    create: {
      chamberId,
      plate: "PIA-9B18",
      brand: "Fiat",
      model: "Strada Freedom 1.3 Cabine Dupla",
      year: 2023,
      fuelType: "FLEX",
      tankCapacityLiters: 55,
      expectedMinKmPerLiter: 9.0,
      expectedMaxKmPerLiter: 14.0,
      currentOdometerKm: 41210,
      monthlyQuotaLiters: 300,
      department: "Apoio Administrativo e Diligências",
      status: "ACTIVE",
      isPublic: true,
    },
  });

  const driver1 = await prisma.driver.upsert({
    where: { chamberId_cnhNumber: { chamberId, cnhNumber: "04829104821" } },
    update: {},
    create: {
      chamberId,
      name: "Sebastião Pereira Neto",
      cpfMasked: "***.412.513-**",
      cnhNumber: "04829104821",
      cnhCategory: "AD",
      cnhExpiresAt: new Date("2029-08-15T00:00:00Z"),
    },
  });

  const driver2 = await prisma.driver.upsert({
    where: { chamberId_cnhNumber: { chamberId, cnhNumber: "05918273645" } },
    update: {},
    create: {
      chamberId,
      name: "Francisco José Alves",
      cpfMasked: "***.614.715-**",
      cnhNumber: "05918273645",
      cnhCategory: "B",
      cnhExpiresAt: new Date("2028-04-20T00:00:00Z"),
    },
  });

  const fuelLogsData = [
    {
      req: "REQ-COMB-2026-001",
      vehicleId: vehicle1.id,
      driverId: driver1.id,
      liters: 38.0,
      unitPrice: "6.190",
      total: "235.22",
      prevKm: 27420,
      km: 27914,
      kml: 13.0,
      days: 28,
      anomaly: false,
    },
    {
      req: "REQ-COMB-2026-002",
      vehicleId: vehicle1.id,
      driverId: driver1.id,
      liters: 36.5,
      unitPrice: "6.190",
      total: "225.94",
      prevKm: 27914,
      km: 28390,
      kml: 13.04,
      days: 15,
      anomaly: false,
    },
    {
      req: "REQ-COMB-2026-003",
      vehicleId: vehicle1.id,
      driverId: driver1.id,
      liters: 41.0,
      unitPrice: "6.250",
      total: "256.25",
      prevKm: 28390,
      km: 28640,
      kml: 6.1, // Anomalia real: abaixo de 10.5 km/L!
      days: 4,
      anomaly: true,
    },
    {
      req: "REQ-COMB-2026-004",
      vehicleId: vehicle2.id,
      driverId: driver2.id,
      liters: 45.0,
      unitPrice: "6.190",
      total: "278.55",
      prevKm: 40230,
      km: 40725,
      kml: 11.0,
      days: 20,
      anomaly: false,
    },
    {
      req: "REQ-COMB-2026-005",
      vehicleId: vehicle2.id,
      driverId: driver2.id,
      liters: 44.0,
      unitPrice: "6.250",
      total: "275.00",
      prevKm: 40725,
      km: 41210,
      kml: 11.02,
      days: 6,
      anomaly: false,
    },
  ];

  let anomalyFuelLogId: string | null = null;
  for (const fl of fuelLogsData) {
    const created = await prisma.fuelLog.upsert({
      where: { chamberId_requisitionNumber: { chamberId, requisitionNumber: fl.req } },
      update: { contractId: ctComb.id },
      create: {
        chamberId,
        vehicleId: fl.vehicleId,
        driverId: fl.driverId,
        contractId: ctComb.id,
        requisitionNumber: fl.req,
        stationName: "Auto Posto Angicalense Ltda",
        fuelType: "GASOLINA",
        liters: fl.liters,
        unitPrice: new Prisma.Decimal(fl.unitPrice),
        totalValue: new Prisma.Decimal(fl.total),
        odometerKm: fl.km,
        previousOdometerKm: fl.prevKm,
        distanceKm: fl.km - fl.prevKm,
        calculatedKmPerLiter: fl.kml,
        authorizedByUserId: staffUsers.ASSET_FLEET_MANAGER.id,
        fueledAt: daysAgo(fl.days),
        hasAnomaly: fl.anomaly,
      },
    });
    if (fl.anomaly) anomalyFuelLogId = created.id;
  }

  if (anomalyFuelLogId) {
    const existingFuelAlerts = await prisma.fuelAlert.count({
      where: { chamberId, fuelLogId: anomalyFuelLogId },
    });
    if (existingFuelAlerts === 0) {
      await prisma.fuelAlert.create({
        data: {
          chamberId,
          fuelLogId: anomalyFuelLogId,
          vehicleId: vehicle1.id,
          alertType: "OUT_OF_RANGE_KML",
          severity: "RED",
          description:
            "Consumo apurado de 6,10 km/L na requisição REQ-COMB-2026-003 (faixa esperada do Onix Plus: 10,5 a 16,5 km/L). Encaminhado para auditoria do Controle Interno.",
        },
      });
    }
  }

  // ==========================================================================
  // 10. REGISTRO INICIAL NA TRILHA DE AUDITORIA IMUTÁVEL
  // ==========================================================================
  const existingAudits = await prisma.auditLog.count({ where: { chamberId } });
  if (existingAudits === 0) {
    await prisma.auditLog.create({
      data: {
        chamberId,
        userId: staffUsers.SUPER_ADMIN.id,
        userRole: "SUPER_ADMIN",
        action: "CHAMBER_SEED_INITIALIZED",
        entityType: "Chamber",
        entityId: chamberId,
        ipAddress: "127.0.0.1",
        contextJson: { preset: "angical-pi", regimento: "Resolução nº 03/2012" },
        payloadJson: { councilors: 9, committees: 4, pntpCriteria: pntpDefs.length },
      },
    });
  }

  console.log("✅ Seed concluído com sucesso para Câmara Municipal de Angical do Piauí-PI!");
  console.log("   -> 9 Vereadores | 4 Comissões Permanentes | 6 Proposições | 2 Sessões");
  console.log("   -> 30 Critérios PNTP 2026 (7 Essenciais + Dim. 1–15 + Dim. 20)");
  console.log("   -> Duodécimos, Licitações, Contratos c/ Fiscais, Empenhos, RGF (2023–2026)");
  console.log("   -> 8 Bens Patrimoniais (QR/TRB/Inventário) | 2 Veículos & 5 Abastecimentos");
  console.log("   -> Senha padrão de desenvolvimento: Camara@2026");
}

main()
  .catch((e) => {
    console.error("❌ Erro ao executar seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

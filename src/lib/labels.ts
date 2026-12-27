/**
 * Dicionário centralizado de rótulos em Português do Brasil (PT-BR) para todos os enums
 * exibidos na interface pública, painel interno, App do Vereador, Painel TV e Atas.
 */

const PT_BR_LABELS: Record<string, string> = {
  // UserRole (RBAC)
  SUPER_ADMIN: "Super Administrador",
  CHAMBER_ADMIN: "Administrador da Câmara",
  PRESIDENT: "Presidente",
  BOARD_MEMBER: "Membro da Mesa Diretora",
  COUNCILOR: "Vereador",
  LEGISLATIVE_SECRETARY: "Secretaria Legislativa",
  LEGAL_COUNSEL: "Assessoria Jurídica",
  INTERNAL_CONTROL: "Controle Interno",
  TRANSPARENCY_EDITOR: "Editor de Transparência",
  ASSET_FLEET_MANAGER: "Gestor de Patrimônio e Frota",

  // BoardRole (Mesa Diretora)
  NONE: "Vereador",
  FIRST_VICE_PRESIDENT: "1º Vice-Presidente",
  SECOND_VICE_PRESIDENT: "2º Vice-Presidente",
  FIRST_SECRETARY: "1º Secretário",
  SECOND_SECRETARY: "2º Secretário",

  // CommitteeType & CommitteeMemberRole
  PERMANENT: "Permanente",
  TEMPORARY: "Temporária",
  CPI: "CPI",
  PROCESSANTE: "Processante",
  RAPPORTEUR: "Relator",
  MEMBER: "Membro",

  // PropositionType
  PL_EXECUTIVE: "Projeto de Lei do Executivo",
  PL_LEGISLATIVE: "Projeto de Lei do Legislativo",
  PLC: "Projeto de Lei Complementar",
  EMENDA_LOM: "Emenda à Lei Orgânica",
  DECRETO_LEGISLATIVO: "Decreto Legislativo",
  RESOLUCAO: "Projeto de Resolução",
  INDICACAO: "Indicação",
  REQUERIMENTO: "Requerimento",
  MOCAO: "Moção",
  VETO: "Veto do Executivo",
  CONTAS_PREFEITO: "Julgamento das Contas do Prefeito",
  OFICIO: "Ofício",

  // PropositionOrigin
  EXECUTIVE: "Poder Executivo",
  LEGISLATIVE: "Poder Legislativo",
  BOARD: "Mesa Diretora",
  COMMITTEE: "Comissão Permanente",
  POPULAR: "Iniciativa Popular",
  TCE: "Tribunal de Contas (TCE-PI)",

  // TramitationRegime
  ORDINARY: "Ordinário (10 dias)",
  PRIORITY: "Prioridade",
  URGENCY_SIMPLE: "Urgência Simples (5 dias)",
  URGENCY_SPECIAL: "Urgência Especial (5 dias)",

  // QuorumType
  SIMPLE_MAJORITY: "Maioria Simples",
  ABSOLUTE_MAJORITY: "Maioria Absoluta",
  TWO_THIRDS: "Dois Terços (2/3)",

  // PropositionStatus
  PROTOCOLLED: "Protocolado",
  TRIAGE: "Em Triagem",
  AWAITING_DISPATCH: "Aguardando Despacho",
  READ_IN_EXPEDIENT: "Lido no Expediente",
  IN_COMMITTEES: "Nas Comissões",
  READY_FOR_AGENDA: "Liberado para Pauta",
  IN_AGENDA: "Em Pauta (Ordem do Dia)",
  APPROVED_FIRST_TURN: "Aprovado em 1º Turno",
  APPROVED: "Aprovado",
  REJECTED: "Rejeitado",
  ARCHIVED_UNCONSTITUTIONAL: "Arquivado (Inconstitucional)",
  SENT_FOR_SANCTION: "Enviado para Sanção",
  SANCTIONED: "Sancionado",
  PROMULGATED: "Promulgado",
  VETOED_PARTIAL: "Vetado Parcialmente",
  VETOED_TOTAL: "Vetado Totalmente",
  VETO_UPHELD: "Veto Mantido",
  VETO_OVERTURNED: "Veto Derrubado",
  WITHDRAWN: "Retirado",

  // CommitteeReviewStatus
  PENDING: "Pendente",
  IN_ANALYSIS: "Em Análise",
  VIEW_REQUESTED: "Com Pedido de Vista",
  OVERDUE: "Prazo Vencido",
  AVOCATED: "Avocado",
  CONCLUDED: "Concluído",
  DISPENSED_BY_PLENARY: "Dispensado pelo Plenário",

  // CommitteeOpinionResult & CommitteeVoteChoice
  FAVORABLE: "Favorável",
  FAVORABLE_WITH_AMENDMENT: "Favorável com Emenda",
  CONTRARY: "Contrário",
  UNCONSTITUTIONAL_UNANIMOUS: "Inconstitucional (Unânime)",
  SEPARATE_VOTE: "Voto em Separado",
  ABSTENTION: "Abstenção",

  // AmendmentType & AmendmentStatus
  SUPPRESSIVE: "Supressiva",
  MODIFICATIVE: "Modificativa",
  ADDITIVE: "Aditiva",
  SUBSTITUTIVE: "Substitutiva",
  IN_COMMITTEE: "Em Comissão",

  // SessionType & SessionStatus & SessionPhase
  EXTRAORDINARY: "Extraordinária",
  SOLEMN: "Solene",
  SPECIAL: "Especial",
  SCHEDULED: "Agendada",
  OPEN: "Aberta",
  IN_EXPEDIENT: "No Expediente",
  IN_ORDER_OF_DAY: "Na Ordem do Dia",
  IN_FINAL_REMARKS: "Considerações Finais",
  SUSPENDED: "Suspensa",
  CLOSED: "Encerrada",
  PEQUENO_EXPEDIENTE: "Pequeno Expediente",
  GRANDE_EXPEDIENTE: "Grande Expediente",
  ORDEM_DO_DIA: "Ordem do Dia",
  CONSIDERACOES_FINAIS: "Considerações Finais",

  // AgendaDiscussionType
  EXPEDIENT_READING: "Leitura no Expediente",
  SINGLE_DISCUSSION: "Discussão Única",
  FIRST_DISCUSSION: "1ª Discussão",
  SECOND_DISCUSSION: "2ª Discussão",
  VETO_APPRECIATION: "Apreciação de Veto",
  URGENCY_DISPENSATION: "Dispensa de Urgência",

  // AgendaVotingStatus & VotingResult & PlenaryVoteChoice
  IN_DISCUSSION: "Em Discussão",
  VOTING_OPEN: "Votação Aberta",
  VOTING_CLOSED: "Votação Encerrada",
  PROCLAIMED: "Proclamado",
  POSTPONED: "Adiado",
  TIED: "Empate",
  YES: "SIM",
  NO: "NÃO",
  ABSTAIN: "Abstenção",
  IMPEDED: "Impedido",

  // AttendanceStatus & CheckinMethod
  PRESENT: "Presente",
  ABSENT: "Ausente",
  JUSTIFIED_ABSENCE: "Ausência Justificada",
  PWA_FULL_VERIFIED: "App PWA (3 Camadas)",
  BOARD_CONTINGENCY: "Contingência da Mesa",

  // MinutesStatus
  DRAFT: "Rascunho",
  UNDER_REVIEW: "Em Revisão",
  FINALIZED_PUBLISHED: "Finalizada e Publicada",

  // SpeechStatus (Tribuna e Fila de Oradores)
  QUEUED: "Na Fila",
  SPEAKING: "Falando",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",

  // PntpLevel & AlertSeverity & AlertSource
  ESSENTIAL: "Essencial",
  MANDATORY: "Obrigatório",
  RECOMMENDED: "Recomendado",
  GREEN: "Em Dia",
  YELLOW: "Atenção",
  ORANGE: "Urgente",
  RED: "Vencido",
  PNTP_CRITERION: "Critério PNTP",
  COMMITTEE_DEADLINE: "Prazo de Comissão",
  SANCTION_VETO: "Prazo de Sanção / Veto",

  // StaffBondType
  EFETIVO: "Efetivo",
  COMISSIONADO: "Comissionado",
  VEREADOR: "Vereador (Agente Político)",
  TEMPORARIO: "Temporário",
  CEDIDO: "Cedido",
  ESTAGIARIO: "Estagiário",
  TERCEIRIZADO: "Terceirizado",

  // InventoryScanStatus
  FOUND: "Localizado",
  DIVERGENT: "Divergente",
  NOT_FOUND: "Não Localizado",

  // Procurement & Contract & Expense
  PREGAO_ELETRONICO: "Pregão Eletrônico",
  DISPENSA: "Dispensa de Licitação",
  INEXIGIBILIDADE: "Inexigibilidade",
  CONCORRENCIA: "Concorrência",
  CONVITE: "Convite",
  HOMOLOGATED: "Homologada",
  DESERTED: "Deserta",
  REVOKED: "Revogada",
  ACTIVE: "Vigente",
  EXPIRED: "Encerrado",
  TERMINATED: "Rescindido",
  ADDENDUM: "Aditivado",
  EMPENHADO: "Empenhado",
  LIQUIDADO: "Liquidado",
  PAGO: "Pago",
  ANULADO: "Anulado",

  // FiscalReportType & LegislativeActType
  RGF: "RGF — Relatório de Gestão Fiscal",
  BALANCO_ANUAL: "Balanço Anual",
  PCA: "Plano de Contratações Anual (PCA)",
  RELATORIO_GESTAO: "Relatório de Gestão",
  PARECER_TCE_CONTAS: "Parecer Prévio do TCE-PI",
  LEI_ORGANICA: "Lei Orgânica",
  REGIMENTO_INTERNO: "Regimento Interno",
  LEI_ORDINARIA: "Lei Ordinária",
  LEI_COMPLEMENTAR: "Lei Complementar",
  ATO_MESA: "Ato da Mesa Diretora",
  JULGAMENTO_CONTAS: "Julgamento das Contas",

  // e-SIC & Ouvidoria
  IN_PROGRESS: "Em Andamento",
  ANSWERED: "Respondido",
  EXTENDED: "Prorrogado",
  APPEALED: "Em Recurso",
  RECEIVED: "Recebida",
  RESPONDED: "Respondida",
  ARCHIVED: "Arquivada",
  RECLAMACAO: "Reclamação",
  SUGESTAO: "Sugestão",
  ELOGIO: "Elogio",
  DENUNCIA: "Denúncia",
  SOLICITACAO: "Solicitação",

  // Patrimônio & Frota/Combustível
  INFORMATICA: "Informática",
  MOBILIARIO: "Mobiliário",
  AUDIOVISUAL: "Audiovisual",
  VEICULO: "Veículo",
  IMOVEL: "Imóvel",
  EQUIPAMENTO: "Equipamento",
  MOVEL: "Bem Móvel",
  OTIMO: "Ótimo",
  BOM: "Bom",
  REGULAR: "Regular",
  INSERVIVEL: "Inservível",
  BAIXADO: "Baixado",
  GASOLINA: "Gasolina",
  ETANOL: "Etanol",
  DIESEL: "Diesel",
  FLEX: "Flex",
  MAINTENANCE: "Em Manutenção",
  INACTIVE: "Inativo",
  OVER_TANK_CAPACITY: "Acima da Capacidade do Tanque",
  OUT_OF_RANGE_KML: "Consumo km/L Fora da Faixa",
  ODOMETER_ROLLBACK: "Regressão de Hodômetro",
  WEEKEND_FUELING: "Abastecimento em Fim de Semana",
  MULTIPLE_DAILY_FUELING: "Múltiplos Abastecimentos no Dia",
  MONTHLY_QUOTA_EXCEEDED: "Cota Mensal Excedida",
  LEILAO: "Leilão / Alienação",
  DOACAO: "Doação",
  FURTO_SINISTRO: "Furto / Sinistro",
  PERMUTA: "Permuta",
};

const SESSION_TYPE_LABELS: Record<string, string> = {
  ORDINARY: "Ordinária",
  EXTRAORDINARY: "Extraordinária",
  SOLEMN: "Solene",
  SPECIAL: "Especial",
};

const COMMITTEE_MEMBER_ROLE_LABELS: Record<string, string> = {
  PRESIDENT: "Presidente",
  RAPPORTEUR: "Relator",
  MEMBER: "Membro",
};

const VEHICLE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Ativo",
  MAINTENANCE: "Em Manutenção",
  INACTIVE: "Inativo",
};

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Vigente",
  EXPIRED: "Encerrado",
  TERMINATED: "Rescindido",
  ADDENDUM: "Aditivado",
};

const ESIC_STATUS_LABELS: Record<string, string> = {
  OPEN: "Aberto",
  IN_PROGRESS: "Em Análise",
  ANSWERED: "Respondido",
  EXTENDED: "Prorrogado",
  APPEALED: "Em Recurso",
  CLOSED: "Concluído",
};

const PROCUREMENT_STATUS_LABELS: Record<string, string> = {
  OPEN: "Em Aberto",
  HOMOLOGATED: "Homologada",
  DESERTED: "Deserta",
  REVOKED: "Revogada",
  CONCLUDED: "Concluída",
};

const REGIME_SHORT_LABELS: Record<string, string> = {
  ORDINARY: "Ordinário",
  PRIORITY: "Prioridade",
  URGENCY_SIMPLE: "Urgência Simples",
  URGENCY_SPECIAL: "Urgência Especial",
};

export function labelPtBr(value: string | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  return PT_BR_LABELS[trimmed] ?? trimmed.replace(/_/g, " ");
}

export function labelSessionType(value: string | null | undefined): string {
  if (!value) return "—";
  return SESSION_TYPE_LABELS[value] ?? labelPtBr(value);
}

export function labelCommitteeMemberRole(value: string | null | undefined): string {
  if (!value) return "Membro";
  return COMMITTEE_MEMBER_ROLE_LABELS[value] ?? labelPtBr(value);
}

export function labelVehicleStatus(value: string | null | undefined): string {
  if (!value) return "—";
  return VEHICLE_STATUS_LABELS[value] ?? labelPtBr(value);
}

export function labelContractStatus(value: string | null | undefined): string {
  if (!value) return "—";
  return CONTRACT_STATUS_LABELS[value] ?? labelPtBr(value);
}

export function labelEsicStatus(value: string | null | undefined): string {
  if (!value) return "—";
  return ESIC_STATUS_LABELS[value] ?? labelPtBr(value);
}

export function labelProcurementStatus(value: string | null | undefined): string {
  if (!value) return "—";
  return PROCUREMENT_STATUS_LABELS[value] ?? labelPtBr(value);
}

export function labelRegimeShort(value: string | null | undefined): string {
  if (!value) return "—";
  return REGIME_SHORT_LABELS[value] ?? labelPtBr(value);
}

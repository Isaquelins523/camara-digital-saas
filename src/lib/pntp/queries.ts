import type {
  AssetCategory,
  AssetCondition,
  ContractStatus,
  ExpenseStatus,
  LegislativeActType,
  ProcurementModality,
  ProcurementStatus,
  PropositionStatus,
  PropositionType,
  StaffBondType,
  VotingResult,
} from "@prisma/client";
import { assertChamberId, prisma } from "@/lib/prisma";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "@/lib/format";
import {
  labelCommitteeMemberRole,
  labelContractStatus,
  labelProcurementStatus,
  labelPtBr,
  labelRegimeShort,
  labelSessionType,
} from "@/lib/labels";
import type { ExportColumn } from "@/lib/export";
import { matchesTransparencySearch } from "./search";

export interface TransparencyFilterParams {
  year?: number | null;
  month?: number | null;
  q?: string;
  status?: string;
  bondType?: string;
  category?: string;
  condition?: string;
  modality?: string;
  type?: string;
  vehicleId?: string;
  committeeCode?: string;
}

export function parseTransparencyFilters(
  searchParams: Record<string, string | string[] | undefined> | URLSearchParams
): TransparencyFilterParams {
  const get = (k: string): string | undefined => {
    if (searchParams instanceof URLSearchParams) {
      return searchParams.get(k) ?? undefined;
    }
    const val = searchParams[k];
    return Array.isArray(val) ? val[0] : val;
  };

  const yearRaw = Number(get("year"));
  const monthRaw = Number(get("month"));

  return {
    year: Number.isInteger(yearRaw) && yearRaw >= 2000 && yearRaw <= 2100 ? yearRaw : null,
    month: Number.isInteger(monthRaw) && monthRaw >= 1 && monthRaw <= 12 ? monthRaw : null,
    q: get("q")?.trim() || "",
    status: get("status")?.trim() || undefined,
    bondType: get("bondType")?.trim() || undefined,
    category: get("category")?.trim() || undefined,
    condition: get("condition")?.trim() || undefined,
    modality: get("modality")?.trim() || undefined,
    type: get("type")?.trim() || undefined,
    vehicleId: get("vehicleId")?.trim() || undefined,
    committeeCode: get("committeeCode")?.trim() || undefined,
  };
}

export function buildFiltersSummary(filters: TransparencyFilterParams): string {
  const parts: string[] = [];
  if (filters.year) parts.push(`Exercício: ${filters.year}`);
  if (filters.month) parts.push(`Mês: ${String(filters.month).padStart(2, "0")}`);
  if (filters.status) parts.push(`Situação: ${filters.status}`);
  if (filters.bondType) parts.push(`Vínculo: ${filters.bondType}`);
  if (filters.category) parts.push(`Categoria: ${filters.category}`);
  if (filters.condition) parts.push(`Estado: ${filters.condition}`);
  if (filters.modality) parts.push(`Modalidade: ${filters.modality}`);
  if (filters.type) parts.push(`Tipo: ${filters.type}`);
  if (filters.committeeCode) parts.push(`Comissão: ${filters.committeeCode}`);
  if (filters.q) parts.push(`Busca: "${filters.q}"`);
  return parts.length > 0 ? parts.join(" | ") : "Todos os registros";
}

function maxDate(dates: Array<Date | null | undefined>, fallback: Date): Date {
  let latest: Date | null = null;
  for (const d of dates) {
    if (d && (!latest || d > latest)) {
      latest = d;
    }
  }
  return latest ?? fallback;
}

export async function getCriterionAndDeclarations(
  chamberIdInput: string,
  codes: string[],
  year?: number | null
) {
  const chamberId = assertChamberId(chamberIdInput);
  const [criteria, declarations, chamber] = await Promise.all([
    prisma.pntpCriterion.findMany({
      where: { chamberId, code: { in: codes } },
      orderBy: { code: "asc" },
    }),
    prisma.nonOccurrenceDeclaration.findMany({
      where: {
        chamberId,
        criterionCode: { in: codes },
        isActive: true,
        ...(year ? { year } : {}),
      },
      include: { declaredByUser: { select: { name: true, role: true } } },
      orderBy: { declaredAt: "desc" },
    }),
    prisma.chamber.findUnique({
      where: { id: chamberId },
      select: { updatedAt: true },
    }),
  ]);

  const fallbackDate = chamber?.updatedAt ?? new Date(0);
  const realUpdatedAt = maxDate(
    criteria.map((c) => c.lastRealUpdatedAt),
    fallbackDate
  );

  return { criteria, declarations, realUpdatedAt, fallbackDate };
}

export async function queryDuodecimos(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.duodecimoRevenue.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.month ? { month: filters.month } : {}),
      },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["3.1"], filters.year),
  ]);

  const rows = rowsRaw.filter((r) =>
    matchesTransparencySearch(
      [r.year, r.month, r.transferDocument, r.notes, "duodecimo repasse"],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryDespesas(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.expense.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.month ? { month: filters.month } : {}),
        ...(filters.status ? { status: filters.status as ExpenseStatus } : {}),
      },
      include: {
        procurement: {
          select: { id: true, processNumber: true, modality: true, object: true, year: true },
        },
        contract: { select: { id: true, contractNumber: true } },
      },
      orderBy: [{ year: "desc" }, { empenhoDate: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["4.1", "4.2", "4.3"], filters.year),
  ]);

  const rows = rowsRaw.filter((e) =>
    matchesTransparencySearch(
      [
        e.empenhoNumber,
        e.creditorName,
        e.creditorDocumentMasked,
        e.budgetFunction,
        e.budgetSubfunction,
        e.budgetProgram,
        e.budgetAction,
        e.expenseElement,
        e.fundingSource,
        e.description,
        e.procurement?.processNumber,
        e.contract?.contractNumber,
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryRgf(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const allowedTypes = ["RGF", "BALANCO_ANUAL", "RELATORIO_GESTAO"] as const;
  const requestedType =
    filters.type && (allowedTypes as readonly string[]).includes(filters.type)
      ? (filters.type as (typeof allowedTypes)[number])
      : undefined;

  const [rowsRaw, meta] = await Promise.all([
    prisma.fiscalReport.findMany({
      where: {
        chamberId,
        type: requestedType ? requestedType : { in: [...allowedTypes] },
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["11.5"], filters.year),
  ]);

  const rows = rowsRaw.filter((r) =>
    matchesTransparencySearch([r.type, r.periodLabel, r.title, r.summary, r.year], filters.q ?? "")
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryDiarias(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.dailyAllowance.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.month ? { month: filters.month } : {}),
      },
      orderBy: [{ year: "desc" }, { departureDate: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["5.1"], filters.year),
  ]);

  const rows = rowsRaw.filter((d) =>
    matchesTransparencySearch(
      [d.beneficiaryName, d.roleTitle, d.destination, d.purpose, d.grantActNumber],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryPessoal(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.staffPayroll.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.month ? { month: filters.month } : {}),
        ...(filters.bondType ? { bondType: filters.bondType as StaffBondType } : {}),
      },
      orderBy: [{ year: "desc" }, { month: "desc" }, { employeeName: "asc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["6.1"], filters.year),
  ]);

  const rows = rowsRaw.filter((p) =>
    matchesTransparencySearch(
      [p.employeeName, p.roleTitle, p.bondType, p.department, p.cpfMasked],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryLicitacoes(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.procurement.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.status ? { status: filters.status as ProcurementStatus } : {}),
        ...(filters.modality ? { modality: filters.modality as ProcurementModality } : {}),
      },
      include: {
        _count: { select: { contracts: true, expenses: true } },
      },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["8.1"], filters.year),
  ]);

  const rows = rowsRaw.filter((p) =>
    matchesTransparencySearch(
      [p.processNumber, p.modality, p.object, p.winnerName, p.winnerDocumentMasked, p.status],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryPca(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.fiscalReport.findMany({
      where: {
        chamberId,
        type: "PCA",
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["8.6"], filters.year),
  ]);

  const rows = rowsRaw.filter((r) =>
    matchesTransparencySearch([r.periodLabel, r.title, r.summary, r.year], filters.q ?? "")
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryFiscaisContratos(
  chamberIdInput: string,
  filters: TransparencyFilterParams
) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.contract.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.status ? { status: filters.status as ContractStatus } : {}),
      },
      include: { procurement: { select: { processNumber: true, modality: true } } },
      orderBy: [{ year: "desc" }, { startDate: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["9.3"], filters.year),
  ]);

  const rows = rowsRaw.filter((ct) =>
    matchesTransparencySearch(
      [
        ct.contractNumber,
        ct.supplierName,
        ct.object,
        ct.fiscalName,
        ct.fiscalRole,
        ct.fiscalAppointmentAct,
        ct.procurement?.processNumber,
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryOrdemCronologica(
  chamberIdInput: string,
  filters: TransparencyFilterParams
) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.expense.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.month ? { month: filters.month } : {}),
        ...(filters.status ? { status: filters.status as ExpenseStatus } : {}),
      },
      include: {
        contract: { select: { contractNumber: true } },
        procurement: { select: { processNumber: true } },
      },
      orderBy: [
        { year: "desc" },
        { chronologicalOrder: "asc" },
        { liquidationDate: "asc" },
        { empenhoDate: "asc" },
      ],
    }),
    getCriterionAndDeclarations(chamberId, ["9.4"], filters.year),
  ]);

  const rows = rowsRaw.filter((e) =>
    matchesTransparencySearch(
      [
        e.empenhoNumber,
        e.creditorName,
        e.description,
        e.contract?.contractNumber,
        e.procurement?.processNumber,
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryVereadores(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.councilorProfile.findMany({
      where: { chamberId, isActive: true },
      include: {
        committeeMemberships: {
          where: { isActive: true },
          include: { committee: { select: { code: true, name: true } } },
        },
      },
      orderBy: [{ boardRole: "asc" }, { parliamentaryName: "asc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["20.1"]),
  ]);

  const rows = rowsRaw.filter((c) =>
    matchesTransparencySearch(
      [
        c.parliamentaryName,
        c.party,
        c.boardRole,
        c.legislature,
        c.biography,
        ...c.committeeMemberships.map((m) => `${m.committee.code} ${m.committee.name}`),
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt };
}

export async function queryLeis(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.legislativeAct.findMany({
      where: {
        chamberId,
        type: filters.type ? (filters.type as LegislativeActType) : { not: "JULGAMENTO_CONTAS" },
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["20.2"], filters.year),
  ]);

  const rows = rowsRaw.filter((a) =>
    matchesTransparencySearch([a.type, a.number, a.year, a.title, a.summary, a.fullText], filters.q ?? "")
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt };
}

export async function queryProjetos(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.proposition.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
        ...(filters.status ? { status: filters.status as PropositionStatus } : {}),
        ...(filters.type ? { type: filters.type as PropositionType } : {}),
      },
      include: {
        authorCouncilor: { select: { parliamentaryName: true, party: true } },
        committeeReviews: {
          include: {
            committee: { select: { code: true, name: true } },
            rapporteur: { select: { parliamentaryName: true } },
          },
        },
      },
      orderBy: [{ year: "desc" }, { protocolledAt: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["20.3"], filters.year),
  ]);

  const rows = rowsRaw.filter((p) =>
    matchesTransparencySearch(
      [p.protocolNumber, p.type, p.number, p.year, p.authorName, p.summary, p.status],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt };
}

export async function queryPautas(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.sessionAgendaItem.findMany({
      where: {
        chamberId,
        ...(filters.year ? { session: { year: filters.year } } : {}),
      },
      include: {
        session: { select: { id: true, number: true, year: true, title: true, type: true, scheduledAt: true, status: true } },
        proposition: { select: { protocolNumber: true, type: true, number: true, year: true, summary: true, authorName: true } },
      },
      orderBy: [{ session: { scheduledAt: "desc" } }, { orderIndex: "asc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["20.4"], filters.year),
  ]);

  const rows = rowsRaw.filter((item) =>
    matchesTransparencySearch(
      [
        item.session.title,
        item.proposition.protocolNumber,
        item.proposition.summary,
        item.proposition.authorName,
        item.discussionType,
        item.quorumType,
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate([meta.realUpdatedAt], meta.fallbackDate);

  return { rows, lastRealUpdatedAt };
}

export async function queryComissoes(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [committees, reviewsRaw, meta] = await Promise.all([
    prisma.committee.findMany({
      where: { chamberId, isActive: true },
      include: {
        members: {
          where: { isActive: true },
          include: { councilor: { select: { parliamentaryName: true, party: true } } },
        },
      },
      orderBy: { orderIndex: "asc" },
    }),
    prisma.committeeReview.findMany({
      where: {
        chamberId,
        ...(filters.year ? { proposition: { year: filters.year } } : {}),
        ...(filters.committeeCode ? { committee: { code: filters.committeeCode } } : {}),
      },
      include: {
        committee: { select: { code: true, name: true } },
        proposition: { select: { protocolNumber: true, type: true, number: true, year: true, summary: true } },
        rapporteur: { select: { parliamentaryName: true } },
        memberVotes: {
          include: { councilor: { select: { parliamentaryName: true } } },
        },
      },
      orderBy: { assignedAt: "desc" },
    }),
    getCriterionAndDeclarations(chamberId, ["20.5"], filters.year),
  ]);

  const reviews = reviewsRaw.filter((r) =>
    matchesTransparencySearch(
      [
        r.committee.code,
        r.committee.name,
        r.proposition.protocolNumber,
        r.proposition.summary,
        r.rapporteur?.parliamentaryName,
        r.opinionText,
        r.status,
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...reviewsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { committees, reviews, lastRealUpdatedAt };
}

export async function queryAtas(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.sessionMinutes.findMany({
      where: {
        chamberId,
        status: "FINALIZED_PUBLISHED",
        ...(filters.year ? { year: filters.year } : {}),
      },
      include: {
        session: {
          include: {
            attendances: {
              include: { councilor: { select: { parliamentaryName: true, party: true } } },
              orderBy: { councilor: { parliamentaryName: "asc" } },
            },
          },
        },
      },
      orderBy: [{ year: "desc" }, { minutesNumber: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["20.6"], filters.year),
  ]);

  const rows = rowsRaw.filter((m) =>
    matchesTransparencySearch(
      [m.minutesNumber, m.year, m.session.title, m.editedContent ?? m.autoGeneratedContent],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt };
}

export async function queryVotacoes(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.plenaryVote.findMany({
      where: {
        chamberId,
        ...(filters.year ? { agendaItem: { session: { year: filters.year } } } : {}),
        ...(filters.status ? { agendaItem: { result: filters.status as VotingResult } } : {}),
      },
      include: {
        councilor: { select: { parliamentaryName: true, party: true } },
        agendaItem: {
          include: {
            session: { select: { number: true, year: true, title: true, scheduledAt: true } },
            proposition: { select: { protocolNumber: true, type: true, number: true, year: true, summary: true } },
          },
        },
      },
      orderBy: { votedAt: "desc" },
    }),
    getCriterionAndDeclarations(chamberId, ["20.7"], filters.year),
  ]);

  const rows = rowsRaw.filter((v) =>
    matchesTransparencySearch(
      [
        v.councilor.parliamentaryName,
        v.councilor.party,
        v.vote,
        v.agendaItem.proposition.protocolNumber,
        v.agendaItem.proposition.summary,
        v.agendaItem.session.title,
      ],
      filters.q ?? ""
    )
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt };
}

export async function queryContasPrefeito(
  chamberIdInput: string,
  filters: TransparencyFilterParams
) {
  const chamberId = assertChamberId(chamberIdInput);
  const [actsRaw, reportsRaw, propsRaw, meta] = await Promise.all([
    prisma.legislativeAct.findMany({
      where: {
        chamberId,
        type: "JULGAMENTO_CONTAS",
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    prisma.fiscalReport.findMany({
      where: {
        chamberId,
        type: "PARECER_TCE_CONTAS",
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: [{ year: "desc" }, { publishedAt: "desc" }],
    }),
    prisma.proposition.findMany({
      where: {
        chamberId,
        type: "CONTAS_PREFEITO",
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: [{ year: "desc" }, { protocolledAt: "desc" }],
    }),
    getCriterionAndDeclarations(chamberId, ["20.8"], filters.year),
  ]);

  const q = filters.q ?? "";
  const acts = actsRaw.filter((a) =>
    matchesTransparencySearch([a.number, a.year, a.title, a.summary], q)
  );
  const reports = reportsRaw.filter((r) =>
    matchesTransparencySearch([r.periodLabel, r.title, r.summary, r.year], q)
  );
  const propositions = propsRaw.filter((p) =>
    matchesTransparencySearch([p.protocolNumber, p.summary, p.status, p.year], q)
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...actsRaw.map((a) => a.updatedAt), ...reportsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { acts, reports, propositions, lastRealUpdatedAt, declarations: meta.declarations };
}

export async function queryTransmissoes(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [rowsRaw, meta] = await Promise.all([
    prisma.legislativeSession.findMany({
      where: {
        chamberId,
        ...(filters.year ? { year: filters.year } : {}),
      },
      orderBy: { scheduledAt: "desc" },
    }),
    getCriterionAndDeclarations(chamberId, ["20.9"], filters.year),
  ]);

  const rows = rowsRaw.filter((s) =>
    matchesTransparencySearch([s.title, s.type, s.year, s.status, s.youtubeStreamUrl], filters.q ?? "")
  );

  const lastRealUpdatedAt = maxDate(
    [meta.realUpdatedAt, ...rowsRaw.map((r) => r.updatedAt)],
    meta.fallbackDate
  );

  return { rows, lastRealUpdatedAt };
}

export async function queryCotasParlamentares(
  chamberIdInput: string,
  filters: TransparencyFilterParams
) {
  const chamberId = assertChamberId(chamberIdInput);
  const meta = await getCriterionAndDeclarations(chamberId, ["20.10"], filters.year);
  return {
    declarations: meta.declarations,
    lastRealUpdatedAt: meta.realUpdatedAt,
  };
}

export async function queryAtividadesParlamentares(
  chamberIdInput: string,
  filters: TransparencyFilterParams
) {
  const chamberId = assertChamberId(chamberIdInput);
  const [councilors, propositions, attendances, plenaryVotes, committeeVotes, meta] =
    await Promise.all([
      prisma.councilorProfile.findMany({
        where: { chamberId, isActive: true },
        orderBy: { parliamentaryName: "asc" },
      }),
      prisma.proposition.findMany({
        where: {
          chamberId,
          authorCouncilorId: { not: null },
          ...(filters.year ? { year: filters.year } : {}),
        },
        select: { authorCouncilorId: true, updatedAt: true },
      }),
      prisma.sessionAttendance.findMany({
        where: {
          chamberId,
          ...(filters.year ? { session: { year: filters.year } } : {}),
        },
        select: { councilorId: true, status: true },
      }),
      prisma.plenaryVote.findMany({
        where: {
          chamberId,
          ...(filters.year ? { agendaItem: { session: { year: filters.year } } } : {}),
        },
        select: { councilorId: true },
      }),
      prisma.committeeMemberVote.findMany({
        where: {
          chamberId,
          ...(filters.year ? { review: { proposition: { year: filters.year } } } : {}),
        },
        select: { councilorId: true },
      }),
      getCriterionAndDeclarations(chamberId, ["20.11"], filters.year),
    ]);

  const rowsAll = councilors.map((c) => {
    const propsCount = propositions.filter((p) => p.authorCouncilorId === c.id).length;
    const cAttendances = attendances.filter((a) => a.councilorId === c.id);
    const presentCount = cAttendances.filter(
      (a) => a.status === "PRESENT" || a.status === "IMPEDED"
    ).length;
    const justifiedCount = cAttendances.filter((a) => a.status === "JUSTIFIED_ABSENCE").length;
    const absentCount = cAttendances.filter((a) => a.status === "ABSENT").length;
    const plenaryVoteCount = plenaryVotes.filter((v) => v.councilorId === c.id).length;
    const committeeVoteCount = committeeVotes.filter((v) => v.councilorId === c.id).length;

    return {
      id: c.id,
      parliamentaryName: c.parliamentaryName,
      party: c.party,
      boardRole: c.boardRole,
      propositionsAuthored: propsCount,
      sessionsPresent: presentCount,
      sessionsJustified: justifiedCount,
      sessionsAbsent: absentCount,
      plenaryVotesCount: plenaryVoteCount,
      committeeVotesCount: committeeVoteCount,
    };
  });

  const rows = rowsAll.filter((r) =>
    matchesTransparencySearch([r.parliamentaryName, r.party, r.boardRole], filters.q ?? "")
  );

  const lastRealUpdatedAt = maxDate([meta.realUpdatedAt], meta.fallbackDate);
  return { rows, lastRealUpdatedAt };
}

export async function queryPatrimonioPublico(
  chamberIdInput: string,
  filters: TransparencyFilterParams
) {
  const chamberId = assertChamberId(chamberIdInput);
  const [assetsRaw, transfersRaw, chamber] = await Promise.all([
    prisma.asset.findMany({
      where: {
        chamberId,
        isPublic: true,
        ...(filters.category ? { category: filters.category as AssetCategory } : {}),
        ...(filters.condition ? { condition: filters.condition as AssetCondition } : {}),
      },
      orderBy: { tombamentoNumber: "asc" },
    }),
    prisma.assetTransfer.findMany({
      where: {
        chamberId,
        asset: { isPublic: true },
      },
      include: { asset: { select: { tombamentoNumber: true, name: true } } },
      orderBy: { transferredAt: "desc" },
      take: 30,
    }),
    prisma.chamber.findUnique({ where: { id: chamberId }, select: { updatedAt: true } }),
  ]);

  const rows = assetsRaw.filter((a) =>
    matchesTransparencySearch(
      [a.tombamentoNumber, a.name, a.category, a.sector, a.responsibleName, a.condition, a.disposalReason],
      filters.q ?? ""
    )
  );

  // Regra estrita: MAX(Asset.updatedAt)
  const lastRealUpdatedAt = maxDate(
    assetsRaw.map((a) => a.updatedAt),
    chamber?.updatedAt ?? new Date(0)
  );

  return { rows, transfers: transfersRaw, lastRealUpdatedAt };
}

export async function queryFrotaPublica(chamberIdInput: string, filters: TransparencyFilterParams) {
  const chamberId = assertChamberId(chamberIdInput);
  const [vehiclesRaw, logsRaw, chamber] = await Promise.all([
    prisma.vehicle.findMany({
      where: { chamberId, isPublic: true },
      orderBy: { plate: "asc" },
    }),
    prisma.fuelLog.findMany({
      where: {
        chamberId,
        vehicle: { isPublic: true },
        ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
      },
      include: {
        vehicle: { select: { id: true, plate: true, brand: true, model: true, department: true } },
      },
      orderBy: { fueledAt: "desc" },
    }),
    prisma.chamber.findUnique({ where: { id: chamberId }, select: { updatedAt: true } }),
  ]);

  const vehicles = vehiclesRaw.filter((v) =>
    matchesTransparencySearch([v.plate, v.brand, v.model, v.department, v.fuelType], filters.q ?? "")
  );

  const filteredLogs = logsRaw.filter((log) => {
    const dt = log.fueledAt;
    if (filters.year && dt.getUTCFullYear() !== filters.year) return false;
    if (filters.month && dt.getUTCMonth() + 1 !== filters.month) return false;
    return matchesTransparencySearch(
      [
        log.requisitionNumber,
        log.stationName,
        log.fuelType,
        log.vehicle.plate,
        log.vehicle.brand,
        log.vehicle.model,
      ],
      filters.q ?? ""
    );
  });

  // Agregado mensal por veículo/combustível (spec PNTP Frota)
  const monthlyMap = new Map<
    string,
    {
      key: string;
      year: number;
      month: number;
      plate: string;
      vehicleLabel: string;
      fuelType: string;
      litersTotal: number;
      valueTotal: number;
      refuelsCount: number;
    }
  >();

  for (const log of filteredLogs) {
    const year = log.fueledAt.getUTCFullYear();
    const month = log.fueledAt.getUTCMonth() + 1;
    const key = `${year}-${month}-${log.vehicleId}-${log.fuelType}`;
    const current = monthlyMap.get(key) ?? {
      key,
      year,
      month,
      plate: log.vehicle.plate,
      vehicleLabel: `${log.vehicle.brand} ${log.vehicle.model}`,
      fuelType: log.fuelType,
      litersTotal: 0,
      valueTotal: 0,
      refuelsCount: 0,
    };
    current.litersTotal += Number(log.liters);
    current.valueTotal += Number(log.totalValue.toString());
    current.refuelsCount += 1;
    monthlyMap.set(key, current);
  }

  const monthlyTotals = Array.from(monthlyMap.values()).sort((a, b) =>
    a.year !== b.year ? b.year - a.year : b.month !== a.month ? b.month - a.month : a.plate.localeCompare(b.plate)
  );

  // Regra estrita: MAX(FuelLog.createdAt)
  const lastRealUpdatedAt = maxDate(
    logsRaw.map((l) => l.createdAt),
    maxDate(
      vehiclesRaw.map((v) => v.updatedAt),
      chamber?.updatedAt ?? new Date(0)
    )
  );

  return { vehicles, fuelLogs: filteredLogs, monthlyTotals, lastRealUpdatedAt };
}

export interface BuiltExportPayload {
  title: string;
  updatedAtLabel: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
  filtersSummary: string;
}

export const SUPPORTED_EXPORT_DATASETS = [
  "duodecimos",
  "despesas",
  "rgf",
  "diarias",
  "pessoal",
  "licitacoes",
  "pca",
  "fiscais",
  "ordem-cronologica",
  "vereadores",
  "leis",
  "projetos",
  "pautas",
  "comissoes",
  "atas",
  "votacoes",
  "contas-prefeito",
  "transmissoes",
  "cotas-parlamentares",
  "atividades-parlamentares",
  "patrimonio",
  "frota",
] as const;

export type ExportDatasetKey = (typeof SUPPORTED_EXPORT_DATASETS)[number];

export async function buildExportPayload(
  chamberIdInput: string,
  dataset: ExportDatasetKey,
  filters: TransparencyFilterParams
): Promise<BuiltExportPayload> {
  const chamberId = assertChamberId(chamberIdInput);
  const filtersSummary = buildFiltersSummary(filters);

  switch (dataset) {
    case "duodecimos": {
      const res = await queryDuodecimos(chamberId, filters);
      return {
        title: "PNTP 3.1 — Receitas / Duodécimos Recebidos",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "competencia", header: "Competência", width: 14 },
          { key: "previsao", header: "Valor Previsto (R$)", width: 18 },
          { key: "recebido", header: "Repasse Recebido (R$)", width: 20 },
          { key: "dataPrevista", header: "Data Prevista", width: 14 },
          { key: "dataEfetiva", header: "Data Efetiva", width: 14 },
          { key: "documento", header: "Documento", width: 18 },
        ],
        rows: res.rows.map((r) => ({
          competencia: `${String(r.month).padStart(2, "0")}/${r.year}`,
          previsao: Number(r.expectedAmount.toString()),
          recebido: Number(r.receivedAmount.toString()),
          dataPrevista: formatDateBR(r.expectedDate),
          dataEfetiva: formatDateBR(r.receivedDate),
          documento: r.transferDocument ?? "—",
        })),
      };
    }

    case "despesas": {
      const res = await queryDespesas(chamberId, filters);
      return {
        title: "PNTP 4.1–4.3 — Despesas Públicas e Vínculo Licitatório",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "empenho", header: "Empenho", width: 16 },
          { key: "data", header: "Data", width: 12 },
          { key: "credor", header: "Credor", width: 30 },
          { key: "documento", header: "CPF/CNPJ", width: 18 },
          { key: "classificacao", header: "Classificação Orçamentária", width: 34 },
          { key: "licitacao", header: "Licitação (4.3)", width: 22 },
          { key: "empenhado", header: "Empenhado (R$)", width: 15 },
          { key: "pago", header: "Pago (R$)", width: 15 },
          { key: "status", header: "Situação", width: 14 },
        ],
        rows: res.rows.map((e) => ({
          empenho: e.empenhoNumber,
          data: formatDateBR(e.empenhoDate),
          credor: e.creditorName,
          documento: e.creditorDocumentMasked,
          classificacao: `${e.budgetFunction} / ${e.budgetSubfunction} / ${e.expenseElement}`,
          licitacao: e.procurement
            ? `${e.procurement.processNumber} (${labelPtBr(e.procurement.modality)})`
            : "Sem vínculo",
          empenhado: Number(e.empenhadoAmount.toString()),
          pago: Number(e.pagoAmount.toString()),
          status: labelPtBr(e.status),
        })),
      };
    }

    case "rgf": {
      const res = await queryRgf(chamberId, filters);
      return {
        title: "PNTP 11.5 — Relatórios de Gestão Fiscal (RGF) e Balanço",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "tipo", header: "Tipo", width: 18 },
          { key: "ano", header: "Exercício", width: 10 },
          { key: "periodo", header: "Período", width: 22 },
          { key: "titulo", header: "Título", width: 38 },
          { key: "despesaPessoal", header: "Despesa Pessoal (R$)", width: 18 },
          { key: "rclPercent", header: "% RCL", width: 10 },
          { key: "publicacao", header: "Publicação", width: 14 },
        ],
        rows: res.rows.map((r) => ({
          tipo: labelPtBr(r.type),
          ano: r.year,
          periodo: r.periodLabel,
          titulo: r.title,
          despesaPessoal: r.totalPersonnelExpense ? Number(r.totalPersonnelExpense.toString()) : "",
          rclPercent: r.netCurrentRevenuePercent ? Number(r.netCurrentRevenuePercent.toString()) : "",
          publicacao: formatDateBR(r.publishedAt),
        })),
      };
    }

    case "diarias": {
      const res = await queryDiarias(chamberId, filters);
      return {
        title: "PNTP 5.1 — Diárias e Passagens Concedidas",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "beneficiario", header: "Beneficiário", width: 28 },
          { key: "cargo", header: "Cargo", width: 22 },
          { key: "destino", header: "Destino", width: 24 },
          { key: "saida", header: "Saída", width: 12 },
          { key: "retorno", header: "Retorno", width: 12 },
          { key: "dias", header: "Dias", width: 8 },
          { key: "valor", header: "Valor (R$)", width: 14 },
          { key: "ato", header: "Ato Concessivo", width: 18 },
        ],
        rows: res.rows.map((d) => ({
          beneficiario: d.beneficiaryName,
          cargo: d.roleTitle,
          destino: d.destination,
          saida: formatDateBR(d.departureDate),
          retorno: formatDateBR(d.returnDate),
          dias: d.daysCount,
          valor: Number(d.amount.toString()),
          ato: d.grantActNumber,
        })),
      };
    }

    case "pessoal": {
      const res = await queryPessoal(chamberId, filters);
      return {
        title: "PNTP 6.1 — Folha de Pagamento e Pessoal",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "competencia", header: "Competência", width: 12 },
          { key: "servidor", header: "Nome", width: 28 },
          { key: "cpf", header: "CPF (LGPD)", width: 16 },
          { key: "cargo", header: "Cargo / Função", width: 26 },
          { key: "vinculo", header: "Vínculo", width: 14 },
          { key: "bruto", header: "Bruto (R$)", width: 14 },
          { key: "descontos", header: "Descontos (R$)", width: 14 },
          { key: "liquido", header: "Líquido (R$)", width: 14 },
        ],
        rows: res.rows.map((p) => ({
          competencia: `${String(p.month).padStart(2, "0")}/${p.year}`,
          servidor: p.employeeName,
          cpf: p.cpfMasked,
          cargo: p.roleTitle,
          vinculo: labelPtBr(p.bondType),
          bruto: Number(p.grossSalary.toString()),
          descontos: Number(p.deductions.toString()),
          liquido: Number(p.netSalary.toString()),
        })),
      };
    }

    case "licitacoes": {
      const res = await queryLicitacoes(chamberId, filters);
      return {
        title: "PNTP 8.1 — Licitações, Dispensas e Inexigibilidades",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "processo", header: "Processo", width: 16 },
          { key: "modalidade", header: "Modalidade", width: 20 },
          { key: "objeto", header: "Objeto", width: 40 },
          { key: "vencedor", header: "Vencedor", width: 28 },
          { key: "estimado", header: "Estimado (R$)", width: 15 },
          { key: "homologado", header: "Homologado (R$)", width: 15 },
          { key: "status", header: "Situação", width: 14 },
        ],
        rows: res.rows.map((p) => ({
          processo: p.processNumber,
          modalidade: labelPtBr(p.modality),
          objeto: p.object,
          vencedor: p.winnerName ?? "Em andamento",
          estimado: Number(p.estimatedValue.toString()),
          homologado: p.awardedValue ? Number(p.awardedValue.toString()) : "",
          status: labelProcurementStatus(p.status),
        })),
      };
    }

    case "pca": {
      const res = await queryPca(chamberId, filters);
      return {
        title: "PNTP 8.6 — Plano de Contratações Anual (PCA)",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "ano", header: "Exercício", width: 12 },
          { key: "periodo", header: "Período", width: 18 },
          { key: "titulo", header: "Título", width: 34 },
          { key: "resumo", header: "Resumo", width: 42 },
          { key: "publicacao", header: "Publicação", width: 14 },
        ],
        rows: res.rows.map((r) => ({
          ano: r.year,
          periodo: r.periodLabel,
          titulo: r.title,
          resumo: r.summary,
          publicacao: formatDateBR(r.publishedAt),
        })),
      };
    }

    case "fiscais": {
      const res = await queryFiscaisContratos(chamberId, filters);
      return {
        title: "PNTP 9.3 — Lista Dedicada de Fiscais de Contrato",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "contrato", header: "Contrato", width: 14 },
          { key: "fornecedor", header: "Contratado", width: 28 },
          { key: "fiscal", header: "Fiscal Designado", width: 24 },
          { key: "cargoFiscal", header: "Cargo", width: 22 },
          { key: "portaria", header: "Ato de Designação", width: 18 },
          { key: "valor", header: "Valor Total (R$)", width: 16 },
          { key: "status", header: "Situação", width: 12 },
        ],
        rows: res.rows.map((c) => ({
          contrato: c.contractNumber,
          fornecedor: c.supplierName,
          fiscal: c.fiscalName,
          cargoFiscal: c.fiscalRole,
          portaria: c.fiscalAppointmentAct,
          valor: Number(c.totalValue.toString()),
          status: labelContractStatus(c.status),
        })),
      };
    }

    case "ordem-cronologica": {
      const res = await queryOrdemCronologica(chamberId, filters);
      return {
        title: "PNTP 9.4 — Ordem Cronológica de Pagamentos",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "ordem", header: "Ordem", width: 8 },
          { key: "empenho", header: "Empenho", width: 16 },
          { key: "credor", header: "Credor", width: 28 },
          { key: "liquidacao", header: "Data Liquidação", width: 15 },
          { key: "pagamento", header: "Data Pagamento", width: 15 },
          { key: "valorPago", header: "Valor Pago (R$)", width: 16 },
          { key: "status", header: "Situação", width: 12 },
        ],
        rows: res.rows.map((e, idx) => ({
          ordem: e.chronologicalOrder ?? idx + 1,
          empenho: e.empenhoNumber,
          credor: e.creditorName,
          liquidacao: formatDateBR(e.liquidationDate),
          pagamento: formatDateBR(e.paymentDate),
          valorPago: Number(e.pagoAmount.toString()),
          status: labelPtBr(e.status),
        })),
      };
    }

    case "vereadores": {
      const res = await queryVereadores(chamberId, filters);
      return {
        title: "PNTP 20.1 — Vereadores, Mesa Diretora e Comissões",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "nome", header: "Vereador(a)", width: 28 },
          { key: "partido", header: "Partido", width: 12 },
          { key: "mesa", header: "Mesa Diretora", width: 20 },
          { key: "legislatura", header: "Legislatura", width: 14 },
          { key: "comissoes", header: "Comissões", width: 32 },
        ],
        rows: res.rows.map((c) => ({
          nome: c.parliamentaryName,
          partido: c.party,
          mesa: labelPtBr(c.boardRole),
          legislatura: c.legislature,
          comissoes:
            c.committeeMemberships
              .map((m) => `${m.committee.code} (${labelCommitteeMemberRole(m.role)})`)
              .join(", ") || "Nenhuma",
        })),
      };
    }

    case "leis": {
      const res = await queryLeis(chamberId, filters);
      return {
        title: "PNTP 20.2 — Leis, Lei Orgânica e Atos Infralegais",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "tipo", header: "Tipo", width: 20 },
          { key: "numero", header: "Número/Ano", width: 14 },
          { key: "titulo", header: "Título", width: 36 },
          { key: "ementa", header: "Ementa / Resumo", width: 42 },
          { key: "publicacao", header: "Publicação", width: 14 },
        ],
        rows: res.rows.map((a) => ({
          tipo: labelPtBr(a.type),
          numero: `${a.number}/${a.year}`,
          titulo: a.title,
          ementa: a.summary,
          publicacao: formatDateBR(a.publishedAt),
        })),
      };
    }

    case "projetos": {
      const res = await queryProjetos(chamberId, filters);
      return {
        title: "PNTP 20.3 — Projetos de Lei e Tramitação",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "protocolo", header: "Protocolo", width: 16 },
          { key: "identificacao", header: "Matéria", width: 22 },
          { key: "autor", header: "Autor", width: 24 },
          { key: "ementa", header: "Ementa", width: 40 },
          { key: "regime", header: "Regime", width: 14 },
          { key: "situacao", header: "Situação", width: 18 },
        ],
        rows: res.rows.map((p) => ({
          protocolo: p.protocolNumber,
          identificacao: `${labelPtBr(p.type)} nº ${String(p.number).padStart(3, "0")}/${p.year}`,
          autor: p.authorName,
          ementa: p.summary,
          regime: labelRegimeShort(p.regime),
          situacao: labelPtBr(p.status),
        })),
      };
    }

    case "pautas": {
      const res = await queryPautas(chamberId, filters);
      return {
        title: "PNTP 20.4 — Pauta das Sessões do Plenário",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "sessao", header: "Sessão", width: 28 },
          { key: "data", header: "Data", width: 14 },
          { key: "ordem", header: "Ordem", width: 8 },
          { key: "materia", header: "Proposição", width: 20 },
          { key: "ementa", header: "Ementa", width: 38 },
          { key: "resultado", header: "Resultado", width: 14 },
        ],
        rows: res.rows.map((item) => ({
          sessao: item.session.title,
          data: formatDateBR(item.session.scheduledAt),
          ordem: item.orderIndex,
          materia: item.proposition.protocolNumber,
          ementa: item.proposition.summary,
          resultado: labelPtBr(item.result ?? item.votingStatus),
        })),
      };
    }

    case "comissoes": {
      const res = await queryComissoes(chamberId, filters);
      return {
        title: "PNTP 20.5 — Pauta e Pareceres das Comissões Permanentes",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "comissao", header: "Comissão", width: 18 },
          { key: "materia", header: "Proposição", width: 18 },
          { key: "relator", header: "Relator(a)", width: 24 },
          { key: "status", header: "Status", width: 16 },
          { key: "parecer", header: "Resultado", width: 22 },
          { key: "prazo", header: "Prazo", width: 14 },
        ],
        rows: res.reviews.map((r) => ({
          comissao: `${r.committee.code} — ${r.committee.name}`,
          materia: r.proposition.protocolNumber,
          relator: r.rapporteur?.parliamentaryName ?? "Não designado",
          status: labelPtBr(r.status),
          parecer: r.opinionResult ? labelPtBr(r.opinionResult) : "Em análise",
          prazo: formatDateBR(r.deadlineAt),
        })),
      };
    }

    case "atas": {
      const res = await queryAtas(chamberId, filters);
      return {
        title: "PNTP 20.6 — Atas das Sessões e Presenças",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "ata", header: "Ata", width: 14 },
          { key: "sessao", header: "Sessão", width: 32 },
          { key: "dataSessao", header: "Data da Sessão", width: 14 },
          { key: "publicacao", header: "Publicação", width: 14 },
          { key: "presentes", header: "Presentes", width: 12 },
          { key: "resumo", header: "Conteúdo", width: 42 },
        ],
        rows: res.rows.map((m) => ({
          ata: `Ata ${String(m.minutesNumber).padStart(3, "0")}/${m.year}`,
          sessao: m.session.title,
          dataSessao: formatDateBR(m.session.scheduledAt),
          publicacao: formatDateBR(m.publishedAt),
          presentes: m.session.attendances.filter(
            (a) => a.status === "PRESENT" || a.status === "IMPEDED"
          ).length,
          resumo: (m.editedContent ?? m.autoGeneratedContent).slice(0, 180),
        })),
      };
    }

    case "votacoes": {
      const res = await queryVotacoes(chamberId, filters);
      return {
        title: "PNTP 20.7 — Lista de Votações Nominais",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "sessao", header: "Sessão", width: 28 },
          { key: "materia", header: "Proposição", width: 18 },
          { key: "vereador", header: "Vereador(a)", width: 24 },
          { key: "partido", header: "Partido", width: 10 },
          { key: "voto", header: "Voto", width: 12 },
          { key: "resultado", header: "Resultado Matéria", width: 16 },
        ],
        rows: res.rows.map((v) => ({
          sessao: v.agendaItem.session.title,
          materia: v.agendaItem.proposition.protocolNumber,
          vereador: v.councilor.parliamentaryName,
          partido: v.councilor.party,
          voto: labelPtBr(v.vote),
          resultado: labelPtBr(v.agendaItem.result),
        })),
      };
    }

    case "contas-prefeito": {
      const res = await queryContasPrefeito(chamberId, filters);
      return {
        title: "PNTP 20.8 — Julgamento das Contas do Prefeito",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "registro", header: "Registro", width: 20 },
          { key: "ano", header: "Ano", width: 10 },
          { key: "titulo", header: "Título / Decreto", width: 34 },
          { key: "resumo", header: "Resumo", width: 42 },
          { key: "data", header: "Data", width: 14 },
        ],
        rows: [
          ...res.acts.map((a) => ({
            registro: `Decreto ${a.number}/${a.year}`,
            ano: a.year,
            titulo: a.title,
            resumo: a.summary,
            data: formatDateBR(a.publishedAt),
          })),
          ...res.propositions.map((p) => ({
            registro: p.protocolNumber,
            ano: p.year,
            titulo: `${labelPtBr(p.type)} (${labelPtBr(p.status)})`,
            resumo: p.summary,
            data: formatDateBR(p.protocolledAt),
          })),
        ],
      };
    }

    case "transmissoes": {
      const res = await queryTransmissoes(chamberId, filters);
      return {
        title: "PNTP 20.9 — Transmissões das Sessões",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "sessao", header: "Sessão", width: 34 },
          { key: "tipo", header: "Tipo", width: 14 },
          { key: "data", header: "Data", width: 14 },
          { key: "status", header: "Status", width: 14 },
          { key: "link", header: "Link Transmissão", width: 38 },
        ],
        rows: res.rows.map((s) => ({
          sessao: s.title,
          tipo: labelSessionType(s.type),
          data: formatDateBR(s.scheduledAt),
          status: labelPtBr(s.status),
          link: s.youtubeStreamUrl ?? "Sem transmissão vinculada",
        })),
      };
    }

    case "cotas-parlamentares": {
      const res = await queryCotasParlamentares(chamberId, filters);
      return {
        title: "PNTP 20.10 — Cotas Parlamentares / Declaração de Não Ocorrência",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "criterio", header: "Critério", width: 12 },
          { key: "periodo", header: "Período", width: 14 },
          { key: "justificativa", header: "Declaração Formal", width: 48 },
          { key: "declaradoEm", header: "Data", width: 14 },
          { key: "hash", header: "Hash SHA-256", width: 24 },
        ],
        rows: res.declarations.map((d) => ({
          criterio: d.criterionCode,
          periodo: d.referencePeriod,
          justificativa: d.justification,
          declaradoEm: formatDateBR(d.declaredAt),
          hash: d.documentHash,
        })),
      };
    }

    case "atividades-parlamentares": {
      const res = await queryAtividadesParlamentares(chamberId, filters);
      return {
        title: "PNTP 20.11 — Atividades Parlamentares por Vereador",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "vereador", header: "Vereador(a)", width: 28 },
          { key: "partido", header: "Partido", width: 10 },
          { key: "proposicoes", header: "Proposições", width: 14 },
          { key: "presencas", header: "Presenças", width: 12 },
          { key: "votosPlenario", header: "Votos Plenário", width: 16 },
          { key: "votosComissao", header: "Votos Comissões", width: 16 },
        ],
        rows: res.rows.map((r) => ({
          vereador: r.parliamentaryName,
          partido: r.party,
          proposicoes: r.propositionsAuthored,
          presencas: r.sessionsPresent,
          votosPlenario: r.plenaryVotesCount,
          votosComissao: r.committeeVotesCount,
        })),
      };
    }

    case "patrimonio": {
      const res = await queryPatrimonioPublico(chamberId, filters);
      return {
        title: "Controle de Patrimônio Público da Câmara",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "tombamento", header: "Tombamento", width: 14 },
          { key: "bem", header: "Descrição do Bem", width: 32 },
          { key: "categoria", header: "Categoria", width: 14 },
          { key: "setor", header: "Setor", width: 22 },
          { key: "responsavel", header: "Responsável", width: 24 },
          { key: "estado", header: "Estado", width: 14 },
          { key: "valorAtual", header: "Valor Contábil (R$)", width: 18 },
        ],
        rows: res.rows.map((a) => ({
          tombamento: a.tombamentoNumber,
          bem: a.name,
          categoria: labelPtBr(a.category),
          setor: a.sector,
          responsavel: a.responsibleName,
          estado: labelPtBr(a.condition),
          valorAtual: Number(a.currentBookValue.toString()),
        })),
      };
    }

    case "frota": {
      const res = await queryFrotaPublica(chamberId, filters);
      return {
        title: "Frota Oficial e Controle de Combustível",
        updatedAtLabel: formatDateTimeBR(res.lastRealUpdatedAt),
        filtersSummary,
        columns: [
          { key: "competencia", header: "Competência", width: 12 },
          { key: "placa", header: "Placa", width: 12 },
          { key: "veiculo", header: "Veículo", width: 26 },
          { key: "combustivel", header: "Combustível", width: 14 },
          { key: "abastecimentos", header: "Qtd.", width: 8 },
          { key: "litros", header: "Litros", width: 12 },
          { key: "valorTotal", header: "Valor Total (R$)", width: 16 },
        ],
        rows: res.monthlyTotals.map((m) => ({
          competencia: `${String(m.month).padStart(2, "0")}/${m.year}`,
          placa: m.plate,
          veiculo: m.vehicleLabel,
          combustivel: labelPtBr(m.fuelType),
          abastecimentos: m.refuelsCount,
          litros: Number(m.litersTotal.toFixed(2)),
          valorTotal: Number(m.valueTotal.toFixed(2)),
        })),
      };
    }
  }
}

export function formatExportFilename(dataset: string, ext: string): string {
  const safe = dataset.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  return `transparencia-${safe}.${ext}`;
}
export function formatBRL(val: number | string): string {
  return formatCurrencyBRL(val);
}

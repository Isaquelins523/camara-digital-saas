import { assertChamberId, prisma } from "@/lib/prisma";
import { formatCurrencyBRL, formatDateBR, normalizeSearchText } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";

export type SearchResultCategory =
  | "PROPOSICAO"
  | "ATO_LEGISLATIVO"
  | "DESPESA"
  | "LICITACAO"
  | "CONTRATO"
  | "VEREADOR"
  | "ATA"
  | "PATRIMONIO"
  | "FROTA"
  | "DIARIA"
  | "PESSOAL";

export interface GlobalSearchResultItem {
  id: string;
  category: SearchResultCategory;
  categoryLabel: string;
  title: string;
  subtitle: string;
  dateLabel: string;
  href: string;
  pntpCode: string;
  year?: number | null;
}

export interface GlobalSearchResponse {
  query: string;
  normalizedQuery: string;
  year: number | null;
  total: number;
  results: GlobalSearchResultItem[];
}

function expandSearchTokenVariants(token: string): string[] {
  const variants = [token];
  if (token.length >= 6) {
    if (token.endsWith("amento") || token.endsWith("imento")) {
      variants.push(token.slice(0, -1));
    }
    if (token.endsWith("ario") || token.endsWith("aria")) {
      variants.push(token.slice(0, -4));
    }
    if (token.endsWith("es") && token.length >= 7) {
      variants.push(token.slice(0, -2));
    }
    if (token.endsWith("s") && !token.endsWith("ss")) {
      variants.push(token.slice(0, -1));
    }
  }
  return Array.from(new Set(variants));
}

export function matchesTransparencySearch(
  fields: Array<string | number | null | undefined>,
  rawQuery: string
): boolean {
  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) return true;

  const haystackRaw = fields
    .filter((f) => f !== null && f !== undefined)
    .map((f) => String(f))
    .join(" ");
  const normHaystack = normalizeSearchText(haystackRaw);

  if (!normHaystack) return false;
  if (normHaystack.includes(normQuery)) return true;

  const queryTokens = normQuery.split(" ").filter(Boolean);
  if (queryTokens.length === 0) return true;

  return queryTokens.every((token) => {
    const variants = expandSearchTokenVariants(token);
    return variants.some((v) => normHaystack.includes(v));
  });
}

export async function searchTransparencyPortal(params: {
  chamberId: string;
  query: string;
  year?: number | null;
  category?: SearchResultCategory | null;
  limit?: number;
}): Promise<GlobalSearchResponse> {
  const chamberId = assertChamberId(params.chamberId);
  const query = params.query.trim();
  const normalizedQuery = normalizeSearchText(query);
  const year = params.year ?? null;
  const limit = Math.min(200, Math.max(10, params.limit ?? 100));

  if (!normalizedQuery && !year && !params.category) {
    return {
      query,
      normalizedQuery,
      year,
      total: 0,
      results: [],
    };
  }

  const [
    propositions,
    acts,
    expenses,
    procurements,
    contracts,
    councilors,
    minutes,
    assets,
    vehicles,
    allowances,
    payrolls,
  ] = await Promise.all([
    prisma.proposition.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      orderBy: { protocolledAt: "desc" },
      take: 150,
    }),
    prisma.legislativeAct.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      orderBy: { publishedAt: "desc" },
      take: 150,
    }),
    prisma.expense.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      include: { procurement: { select: { processNumber: true, modality: true } } },
      orderBy: { empenhoDate: "desc" },
      take: 200,
    }),
    prisma.procurement.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      orderBy: { publishedAt: "desc" },
      take: 150,
    }),
    prisma.contract.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      orderBy: { startDate: "desc" },
      take: 150,
    }),
    prisma.councilorProfile.findMany({
      where: { chamberId, isActive: true },
      orderBy: { parliamentaryName: "asc" },
      take: 50,
    }),
    prisma.sessionMinutes.findMany({
      where: {
        chamberId,
        status: "FINALIZED_PUBLISHED",
        ...(year ? { year } : {}),
      },
      include: { session: { select: { number: true, title: true, scheduledAt: true } } },
      orderBy: { publishedAt: "desc" },
      take: 100,
    }),
    prisma.asset.findMany({
      where: { chamberId, isPublic: true },
      orderBy: { updatedAt: "desc" },
      take: 150,
    }),
    prisma.vehicle.findMany({
      where: { chamberId, isPublic: true },
      orderBy: { plate: "asc" },
      take: 50,
    }),
    prisma.dailyAllowance.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      orderBy: { departureDate: "desc" },
      take: 150,
    }),
    prisma.staffPayroll.findMany({
      where: { chamberId, ...(year ? { year } : {}) },
      orderBy: [{ year: "desc" }, { month: "desc" }, { employeeName: "asc" }],
      take: 150,
    }),
  ]);

  const results: GlobalSearchResultItem[] = [];

  for (const p of propositions) {
    if (
      matchesTransparencySearch(
        [p.protocolNumber, p.type, `${p.number}/${p.year}`, p.authorName, p.summary, p.fullText, p.status],
        query
      )
    ) {
      results.push({
        id: `prop-${p.id}`,
        category: "PROPOSICAO",
        categoryLabel: "Proposição Legislativa",
        title: `${labelPtBr(p.type)} nº ${String(p.number).padStart(3, "0")}/${p.year} (${p.protocolNumber})`,
        subtitle: `${p.authorName} — ${p.summary}`,
        dateLabel: formatDateBR(p.protocolledAt),
        href: `/transparencia/projetos?year=${p.year}&q=${encodeURIComponent(p.protocolNumber)}`,
        pntpCode: "20.3",
        year: p.year,
      });
    }
  }

  for (const a of acts) {
    if (
      matchesTransparencySearch(
        [a.type, a.number, a.year, a.title, a.summary, a.fullText],
        query
      )
    ) {
      const isAccounts = a.type === "JULGAMENTO_CONTAS";
      results.push({
        id: `act-${a.id}`,
        category: "ATO_LEGISLATIVO",
        categoryLabel: isAccounts ? "Julgamento de Contas" : "Lei / Ato Legislativo",
        title: a.title,
        subtitle: a.summary,
        dateLabel: formatDateBR(a.publishedAt),
        href: isAccounts
          ? `/transparencia/contas-prefeito?year=${a.year}`
          : `/transparencia/leis?year=${a.year}&q=${encodeURIComponent(a.number)}`,
        pntpCode: isAccounts ? "20.8" : "20.2",
        year: a.year,
      });
    }
  }

  for (const e of expenses) {
    if (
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
          "despesa orçamentário empenho",
        ],
        query
      )
    ) {
      results.push({
        id: `exp-${e.id}`,
        category: "DESPESA",
        categoryLabel: "Despesa Pública",
        title: `Empenho ${e.empenhoNumber} — ${e.creditorName}`,
        subtitle: `${e.expenseElement} • ${formatCurrencyBRL(e.pagoAmount)} • ${e.description}`,
        dateLabel: formatDateBR(e.empenhoDate),
        href: `/transparencia/despesas?year=${e.year}&q=${encodeURIComponent(e.empenhoNumber)}`,
        pntpCode: "4.1",
        year: e.year,
      });
    }
  }

  for (const pr of procurements) {
    if (
      matchesTransparencySearch(
        [pr.processNumber, pr.modality, pr.object, pr.winnerName, pr.status, "licitação pregão dispensa"],
        query
      )
    ) {
      results.push({
        id: `proc-${pr.id}`,
        category: "LICITACAO",
        categoryLabel: "Licitação / Contratação",
        title: `${pr.processNumber} (${labelPtBr(pr.modality)}) — ${pr.winnerName ?? "Em andamento"}`,
        subtitle: pr.object,
        dateLabel: formatDateBR(pr.publishedAt),
        href: `/transparencia/licitacoes?year=${pr.year}&q=${encodeURIComponent(pr.processNumber)}`,
        pntpCode: "8.1",
        year: pr.year,
      });
    }
  }

  for (const ct of contracts) {
    if (
      matchesTransparencySearch(
        [ct.contractNumber, ct.supplierName, ct.object, ct.fiscalName, ct.fiscalAppointmentAct, "contrato fiscal"],
        query
      )
    ) {
      results.push({
        id: `ct-${ct.id}`,
        category: "CONTRATO",
        categoryLabel: "Contrato e Fiscal",
        title: `Contrato ${ct.contractNumber} — ${ct.supplierName}`,
        subtitle: `Fiscal: ${ct.fiscalName} (${ct.fiscalAppointmentAct}) • ${ct.object}`,
        dateLabel: formatDateBR(ct.startDate),
        href: `/transparencia/fiscais-contratos?year=${ct.year}&q=${encodeURIComponent(ct.contractNumber)}`,
        pntpCode: "9.3",
        year: ct.year,
      });
    }
  }

  for (const c of councilors) {
    if (
      matchesTransparencySearch(
        [c.parliamentaryName, c.party, c.legislature, c.boardRole, c.biography, "vereador parlamentar"],
        query
      )
    ) {
      results.push({
        id: `counc-${c.id}`,
        category: "VEREADOR",
        categoryLabel: "Vereador(a)",
        title: `${c.parliamentaryName} (${c.party})`,
        subtitle: `Legislatura ${c.legislature}${c.boardRole !== "NONE" ? ` • ${labelPtBr(c.boardRole)}` : ""}`,
        dateLabel: formatDateBR(c.mandateStart),
        href: `/transparencia/vereadores?q=${encodeURIComponent(c.parliamentaryName)}`,
        pntpCode: "20.1",
      });
    }
  }

  for (const m of minutes) {
    const content = m.editedContent ?? m.autoGeneratedContent;
    if (
      matchesTransparencySearch(
        [m.minutesNumber, m.year, m.session.title, content, "ata sessão"],
        query
      )
    ) {
      results.push({
        id: `min-${m.id}`,
        category: "ATA",
        categoryLabel: "Ata de Sessão",
        title: `Ata nº ${String(m.minutesNumber).padStart(3, "0")}/${m.year} — ${m.session.title}`,
        subtitle: content.slice(0, 160),
        dateLabel: formatDateBR(m.publishedAt),
        href: `/transparencia/atas?year=${m.year}`,
        pntpCode: "20.6",
        year: m.year,
      });
    }
  }

  for (const asset of assets) {
    if (
      matchesTransparencySearch(
        [asset.tombamentoNumber, asset.name, asset.description, asset.category, asset.sector, asset.responsibleName, "patrimônio bem"],
        query
      )
    ) {
      results.push({
        id: `asset-${asset.id}`,
        category: "PATRIMONIO",
        categoryLabel: "Patrimônio Público",
        title: `${asset.tombamentoNumber} — ${asset.name}`,
        subtitle: `${asset.sector} • Estado: ${labelPtBr(asset.condition)} • Valor atual: ${formatCurrencyBRL(asset.currentBookValue)}`,
        dateLabel: formatDateBR(asset.acquisitionDate),
        href: `/transparencia/patrimonio?q=${encodeURIComponent(asset.tombamentoNumber)}`,
        pntpCode: "PATRIMONIO",
      });
    }
  }

  for (const v of vehicles) {
    if (
      matchesTransparencySearch(
        [v.plate, v.brand, v.model, v.fuelType, v.department, "frota veículo combustível"],
        query
      )
    ) {
      results.push({
        id: `veh-${v.id}`,
        category: "FROTA",
        categoryLabel: "Frota Oficial",
        title: `${v.plate} — ${v.brand} ${v.model} (${v.year})`,
        subtitle: `${v.department} • ${labelPtBr(v.fuelType)} • Hodômetro: ${v.currentOdometerKm} km`,
        dateLabel: formatDateBR(v.updatedAt),
        href: `/transparencia/frota?q=${encodeURIComponent(v.plate)}`,
        pntpCode: "FROTA",
      });
    }
  }

  for (const d of allowances) {
    if (
      matchesTransparencySearch(
        [d.beneficiaryName, d.roleTitle, d.destination, d.purpose, d.grantActNumber, "diária passagem"],
        query
      )
    ) {
      results.push({
        id: `diaria-${d.id}`,
        category: "DIARIA",
        categoryLabel: "Diária / Passagem",
        title: `${d.beneficiaryName} — ${d.destination}`,
        subtitle: `${formatCurrencyBRL(d.amount)} (${d.grantActNumber}) • ${d.purpose}`,
        dateLabel: formatDateBR(d.departureDate),
        href: `/transparencia/diarias?year=${d.year}&q=${encodeURIComponent(d.beneficiaryName)}`,
        pntpCode: "5.1",
        year: d.year,
      });
    }
  }

  for (const s of payrolls) {
    if (
      matchesTransparencySearch(
        [s.employeeName, s.roleTitle, s.bondType, s.department, "pessoal folha servidor"],
        query
      )
    ) {
      results.push({
        id: `staff-${s.id}`,
        category: "PESSOAL",
        categoryLabel: "Folha de Pessoal",
        title: `${s.employeeName} — ${s.roleTitle}`,
        subtitle: `Vínculo: ${labelPtBr(s.bondType)} • ${s.department} • Líquido: ${formatCurrencyBRL(s.netSalary)}`,
        dateLabel: `${String(s.month).padStart(2, "0")}/${s.year}`,
        href: `/transparencia/pessoal?year=${s.year}&q=${encodeURIComponent(s.employeeName)}`,
        pntpCode: "6.1",
        year: s.year,
      });
    }
  }

  const filteredByCategory = params.category
    ? results.filter((r) => r.category === params.category)
    : results;

  return {
    query,
    normalizedQuery,
    year,
    total: filteredByCategory.length,
    results: filteredByCategory.slice(0, limit),
  };
}

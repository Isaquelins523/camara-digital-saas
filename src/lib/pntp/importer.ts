import type { ExpenseStatus, StaffBondType, UserRole } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { assertChamberId, prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/audit";
import { parseSpreadsheetBuffer } from "@/lib/export";
import { maskCpf, normalizeSearchText } from "@/lib/format";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";

export const IMPORTABLE_DATASETS = ["despesas", "duodecimos", "pessoal"] as const;
export type ImportableDataset = (typeof IMPORTABLE_DATASETS)[number];

export class PntpImportValidationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function parseBrDecimal(raw: unknown): number {
  if (typeof raw === "number") return raw;
  const text = String(raw ?? "").trim();
  if (!text) return NaN;
  const cleaned = text.replace(/^R\$\s*/i, "").replace(/\s+/g, "");
  // Formato BR com vírgula decimal: 1.234,56 -> 1234.56
  if (/^-?\d{1,3}(\.\d{3})*,\d+$/.test(cleaned) || /^-?\d+,\d+$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, "").replace(",", "."));
  }
  return Number(cleaned);
}

function parseDateValue(raw: unknown, fallback?: Date): Date {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
  const text = String(raw ?? "").trim();
  if (!text) {
    if (fallback) return fallback;
    throw new PntpImportValidationError("Data obrigatória ausente na planilha.");
  }
  // dd/mm/yyyy
  const brMatch = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    return new Date(Date.UTC(Number(brMatch[3]), Number(brMatch[2]) - 1, Number(brMatch[1])));
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    if (fallback) return fallback;
    throw new PntpImportValidationError(`Data inválida na planilha: "${text}"`);
  }
  return parsed;
}

function normalizeRowKeys(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    const cleanKey = normalizeSearchText(k).replace(/[^a-z0-9]/g, "");
    out[cleanKey] = v === null || v === undefined ? "" : String(v).trim();
  }
  return out;
}

function pickField(norm: Record<string, string>, candidates: string[]): string {
  for (const c of candidates) {
    const k = normalizeSearchText(c).replace(/[^a-z0-9]/g, "");
    if (norm[k] !== undefined && norm[k] !== "") {
      return norm[k];
    }
  }
  return "";
}

function normalizeMaskedCpfOrDoc(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "***.***.***-**";
  if (trimmed.includes("*")) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11) {
    return maskCpf(digits);
  }
  // CNPJ (14 dígitos) pode ser exibido institucionalmente conforme PNTP
  return trimmed;
}

function ensureMaskedPayrollCpf(raw: string): string {
  const trimmed = raw.trim();
  if (/^\*\*\*\.\d{3}\.\d{3}-\*\*$/.test(trimmed)) {
    return trimmed;
  }
  return maskCpf(trimmed);
}

const duodecimoRowSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  expectedAmount: z.number().nonnegative(),
  receivedAmount: z.number().nonnegative(),
  expectedDate: z.date(),
  receivedDate: z.date().nullable(),
  transferDocument: z.string().nullable(),
  notes: z.string().nullable(),
});

const despesaRowSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  empenhoNumber: z.string().min(2),
  empenhoDate: z.date(),
  creditorName: z.string().min(2),
  creditorDocumentMasked: z.string().min(3),
  budgetFunction: z.string().min(2),
  budgetSubfunction: z.string().min(2),
  budgetProgram: z.string().min(2),
  budgetAction: z.string().min(2),
  expenseElement: z.string().min(2),
  fundingSource: z.string().min(2),
  description: z.string().min(2),
  empenhadoAmount: z.number().nonnegative(),
  liquidadoAmount: z.number().nonnegative(),
  pagoAmount: z.number().nonnegative(),
  procurementRef: z.string().min(1, "Vínculo com licitação (PNTP 4.3) é obrigatório."),
  contractNumber: z.string().nullable(),
  status: z.enum(["EMPENHADO", "LIQUIDADO", "PAGO", "ANULADO"]),
  chronologicalOrder: z.number().int().positive().nullable(),
});

const pessoalRowSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  employeeName: z.string().min(2),
  cpfMasked: z.string().regex(/^\*\*\*\.\d{3}\.\d{3}-\*\*$/, "CPF deve ser válido ou mascarado LGPD."),
  roleTitle: z.string().min(2),
  bondType: z.enum(["VEREADOR", "EFETIVO", "COMISSIONADO", "ESTAGIARIO", "TERCEIRIZADO"]),
  department: z.string().min(2),
  grossSalary: z.number().nonnegative(),
  deductions: z.number().nonnegative(),
  netSalary: z.number().nonnegative(),
});

export async function importPntpDataset(params: {
  chamberId: string;
  userId: string;
  userRole: UserRole;
  dataset: ImportableDataset;
  fileBuffer?: Buffer;
  filename?: string;
  rows?: Array<Record<string, unknown>>;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const chamberId = assertChamberId(params.chamberId);

  let rawRows: Array<Record<string, unknown>> = params.rows ?? [];
  if (params.fileBuffer) {
    const parsed = parseSpreadsheetBuffer(params.fileBuffer, params.filename ?? "import.csv");
    rawRows = parsed.rows;
  }

  if (!rawRows || rawRows.length === 0) {
    throw new PntpImportValidationError("Planilha vazia ou sem linhas válidas para importação.", 400);
  }

  const now = new Date();

  if (params.dataset === "duodecimos") {
    const validated = rawRows.map((raw, idx) => {
      const n = normalizeRowKeys(raw);
      const year = Number(pickField(n, ["year", "ano", "exercicio"]));
      const month = Number(pickField(n, ["month", "mes"]));
      const expectedAmount = parseBrDecimal(
        pickField(n, ["expectedAmount", "valorprevisto", "previsao", "previsto"])
      );
      const receivedAmount = parseBrDecimal(
        pickField(n, ["receivedAmount", "valorrecebido", "recebido", "repasserecebido"])
      );
      const defaultExpected = Number.isInteger(year) && Number.isInteger(month)
        ? new Date(Date.UTC(year, month - 1, 20))
        : undefined;
      const expectedDate = parseDateValue(
        pickField(n, ["expectedDate", "dataprevista"]),
        defaultExpected
      );
      const recRaw = pickField(n, ["receivedDate", "dataefetiva", "datarecebimento"]);
      const receivedDate = recRaw ? parseDateValue(recRaw) : null;

      const parsed = duodecimoRowSchema.safeParse({
        year,
        month,
        expectedAmount,
        receivedAmount,
        expectedDate,
        receivedDate,
        transferDocument: pickField(n, ["transferDocument", "documento", "ted"]) || null,
        notes: pickField(n, ["notes", "observacao", "obs"]) || null,
      });
      if (!parsed.success) {
        throw new PntpImportValidationError(
          `Linha ${idx + 1} inválida em Duodécimos: ${parsed.error.issues[0]?.message}`,
          400
        );
      }
      return parsed.data;
    });

    const importedCount = await prisma.$transaction(async (tx) => {
      for (const item of validated) {
        await tx.duodecimoRevenue.upsert({
          where: { chamberId_year_month: { chamberId, year: item.year, month: item.month } },
          update: {
            expectedAmount: new Prisma.Decimal(item.expectedAmount.toFixed(2)),
            receivedAmount: new Prisma.Decimal(item.receivedAmount.toFixed(2)),
            expectedDate: item.expectedDate,
            receivedDate: item.receivedDate,
            transferDocument: item.transferDocument,
            notes: item.notes,
          },
          create: {
            chamberId,
            year: item.year,
            month: item.month,
            expectedAmount: new Prisma.Decimal(item.expectedAmount.toFixed(2)),
            receivedAmount: new Prisma.Decimal(item.receivedAmount.toFixed(2)),
            expectedDate: item.expectedDate,
            receivedDate: item.receivedDate,
            transferDocument: item.transferDocument,
            notes: item.notes,
          },
        });
      }
      await markPntpCriteriaUpdated({ chamberId, codes: ["3.1"], updatedAt: now, tx });
      return validated.length;
    });

    await createAuditLog({
      chamberId,
      userId: params.userId,
      userRole: params.userRole,
      action: "PNTP_IMPORT_DUODECIMOS",
      entityType: "DuodecimoRevenue",
      entityId: `${chamberId}:duodecimos`,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      payload: { importedCount, criteriaUpdated: ["3.1"] },
    });

    return { dataset: params.dataset, importedCount, criteriaUpdated: ["3.1"] };
  }

  if (params.dataset === "despesas") {
    const validated = rawRows.map((raw, idx) => {
      const n = normalizeRowKeys(raw);
      const year = Number(pickField(n, ["year", "ano", "exercicio"]));
      const month = Number(pickField(n, ["month", "mes"]));
      const empenhoNumber = pickField(n, ["empenhoNumber", "empenho", "numeroempenho"]);
      const empenhoDate = parseDateValue(
        pickField(n, ["empenhoDate", "dataempenho", "data"]),
        Number.isInteger(year) && Number.isInteger(month)
          ? new Date(Date.UTC(year, month - 1, 10))
          : undefined
      );
      const creditorName = pickField(n, ["creditorName", "credor", "fornecedor"]);
      const creditorDocumentMasked = normalizeMaskedCpfOrDoc(
        pickField(n, ["creditorDocumentMasked", "creditorDocument", "cpfcnpj", "documento", "cnpj", "cpf"])
      );
      const empenhadoAmount = parseBrDecimal(
        pickField(n, ["empenhadoAmount", "empenhado", "valorempenhado"])
      );
      const liqStr = pickField(n, ["liquidadoAmount", "liquidado", "valorliquidado"]);
      const pagoStr = pickField(n, ["pagoAmount", "pago", "valorpago"]);
      const liquidadoAmount = liqStr ? parseBrDecimal(liqStr) : empenhadoAmount;
      const pagoAmount = pagoStr ? parseBrDecimal(pagoStr) : liquidadoAmount;

      const procurementRef = pickField(n, [
        "procurementId",
        "processNumber",
        "processolicitatorio",
        "licitacao",
        "processo",
      ]);

      const rawStatus = (pickField(n, ["status", "situacao"]) || "PAGO").toUpperCase();
      const status = (["EMPENHADO", "LIQUIDADO", "PAGO", "ANULADO"].includes(rawStatus)
        ? rawStatus
        : "PAGO") as ExpenseStatus;

      const orderRaw = Number(pickField(n, ["chronologicalOrder", "ordem", "ordemcronologica"]));

      const parsed = despesaRowSchema.safeParse({
        year,
        month,
        empenhoNumber,
        empenhoDate,
        creditorName,
        creditorDocumentMasked,
        budgetFunction: pickField(n, ["budgetFunction", "funcao"]) || "01 - Legislativa",
        budgetSubfunction: pickField(n, ["budgetSubfunction", "subfuncao"]) || "031 - Ação Legislativa",
        budgetProgram:
          pickField(n, ["budgetProgram", "programa"]) || "0001 - Processo Legislativo e Fiscalização",
        budgetAction:
          pickField(n, ["budgetAction", "acao"]) || "2001 - Manutenção das Atividades da Câmara",
        expenseElement:
          pickField(n, ["expenseElement", "elemento", "elementodespesa"]) ||
          "3.3.90.39.00 - Outros Serviços de Terceiros",
        fundingSource:
          pickField(n, ["fundingSource", "fonte"]) || "15000000 - Recursos de Duodécimo",
        description:
          pickField(n, ["description", "descricao", "historico"]) || `Empenho ${empenhoNumber}`,
        empenhadoAmount,
        liquidadoAmount,
        pagoAmount,
        procurementRef,
        contractNumber: pickField(n, ["contractNumber", "contrato"]) || null,
        status,
        chronologicalOrder: Number.isInteger(orderRaw) && orderRaw > 0 ? orderRaw : null,
      });

      if (!parsed.success) {
        throw new PntpImportValidationError(
          `Linha ${idx + 1} inválida em Despesas (PNTP 4.3 exige licitação): ${parsed.error.issues[0]?.message}`,
          400
        );
      }
      return parsed.data;
    });

    // Resolve e valida vínculo obrigatório com Procurement na MESMA Câmara (Essencial 4.3)
    const chamberProcurements = await prisma.procurement.findMany({
      where: { chamberId },
      select: { id: true, processNumber: true },
    });
    const procById = new Map(chamberProcurements.map((p) => [p.id, p.id]));
    const procByNumber = new Map(
      chamberProcurements.map((p) => [p.processNumber.trim().toLowerCase(), p.id])
    );

    const chamberContracts = await prisma.contract.findMany({
      where: { chamberId },
      select: { id: true, contractNumber: true },
    });
    const contractByNumber = new Map(
      chamberContracts.map((c) => [c.contractNumber.trim().toLowerCase(), c.id])
    );

    const resolvedItems = validated.map((item, idx) => {
      const resolvedProcId =
        procById.get(item.procurementRef) ??
        procByNumber.get(item.procurementRef.trim().toLowerCase());
      if (!resolvedProcId) {
        throw new PntpImportValidationError(
          `Linha ${idx + 1} rejeitada (PNTP 4.3): licitação/processo "${item.procurementRef}" não encontrado nesta Câmara.`,
          400
        );
      }
      const resolvedContractId = item.contractNumber
        ? contractByNumber.get(item.contractNumber.trim().toLowerCase()) ?? null
        : null;
      return { ...item, resolvedProcId, resolvedContractId };
    });

    const importedCount = await prisma.$transaction(async (tx) => {
      for (const item of resolvedItems) {
        await tx.expense.upsert({
          where: {
            chamberId_empenhoNumber_year: {
              chamberId,
              empenhoNumber: item.empenhoNumber,
              year: item.year,
            },
          },
          update: {
            month: item.month,
            empenhoDate: item.empenhoDate,
            creditorName: item.creditorName,
            creditorDocumentMasked: item.creditorDocumentMasked,
            budgetFunction: item.budgetFunction,
            budgetSubfunction: item.budgetSubfunction,
            budgetProgram: item.budgetProgram,
            budgetAction: item.budgetAction,
            expenseElement: item.expenseElement,
            fundingSource: item.fundingSource,
            description: item.description,
            empenhadoAmount: new Prisma.Decimal(item.empenhadoAmount.toFixed(2)),
            liquidadoAmount: new Prisma.Decimal(item.liquidadoAmount.toFixed(2)),
            pagoAmount: new Prisma.Decimal(item.pagoAmount.toFixed(2)),
            liquidationDate: item.status !== "EMPENHADO" ? item.empenhoDate : null,
            paymentDate: item.status === "PAGO" ? item.empenhoDate : null,
            chronologicalOrder: item.chronologicalOrder,
            procurementId: item.resolvedProcId,
            contractId: item.resolvedContractId,
            status: item.status,
          },
          create: {
            chamberId,
            year: item.year,
            month: item.month,
            empenhoNumber: item.empenhoNumber,
            empenhoDate: item.empenhoDate,
            creditorName: item.creditorName,
            creditorDocumentMasked: item.creditorDocumentMasked,
            budgetFunction: item.budgetFunction,
            budgetSubfunction: item.budgetSubfunction,
            budgetProgram: item.budgetProgram,
            budgetAction: item.budgetAction,
            expenseElement: item.expenseElement,
            fundingSource: item.fundingSource,
            description: item.description,
            empenhadoAmount: new Prisma.Decimal(item.empenhadoAmount.toFixed(2)),
            liquidadoAmount: new Prisma.Decimal(item.liquidadoAmount.toFixed(2)),
            pagoAmount: new Prisma.Decimal(item.pagoAmount.toFixed(2)),
            liquidationDate: item.status !== "EMPENHADO" ? item.empenhoDate : null,
            paymentDate: item.status === "PAGO" ? item.empenhoDate : null,
            chronologicalOrder: item.chronologicalOrder,
            procurementId: item.resolvedProcId,
            contractId: item.resolvedContractId,
            status: item.status,
          },
        });
      }
      await markPntpCriteriaUpdated({
        chamberId,
        codes: ["4.1", "4.2", "4.3", "9.4"],
        updatedAt: now,
        tx,
      });
      return resolvedItems.length;
    });

    await createAuditLog({
      chamberId,
      userId: params.userId,
      userRole: params.userRole,
      action: "PNTP_IMPORT_DESPESAS",
      entityType: "Expense",
      entityId: `${chamberId}:despesas`,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      payload: { importedCount, criteriaUpdated: ["4.1", "4.2", "4.3", "9.4"] },
    });

    return { dataset: params.dataset, importedCount, criteriaUpdated: ["4.1", "4.2", "4.3", "9.4"] };
  }

  // dataset === "pessoal"
  const validatedPayroll = rawRows.map((raw, idx) => {
    const n = normalizeRowKeys(raw);
    const year = Number(pickField(n, ["year", "ano", "exercicio"]));
    const month = Number(pickField(n, ["month", "mes"]));
    const employeeName = pickField(n, ["employeeName", "nome", "servidor"]);
    const cpfMasked = ensureMaskedPayrollCpf(pickField(n, ["cpf", "cpfMasked", "cpflgpd"]));
    const roleTitle = pickField(n, ["roleTitle", "cargo", "funcao"]);
    const rawBond = pickField(n, ["bondType", "vinculo"]).toUpperCase();
    const bondType = (
      ["VEREADOR", "EFETIVO", "COMISSIONADO", "ESTAGIARIO", "TERCEIRIZADO"].includes(rawBond)
        ? rawBond
        : "EFETIVO"
    ) as StaffBondType;
    const department = pickField(n, ["department", "setor", "lotacao"]) || "Secretaria Geral";
    const grossSalary = parseBrDecimal(pickField(n, ["grossSalary", "bruto", "salariobruto"]));
    const dedStr = pickField(n, ["deductions", "descontos"]);
    const deductions = dedStr ? parseBrDecimal(dedStr) : 0;
    const netStr = pickField(n, ["netSalary", "liquido", "salarioliquido"]);
    const netSalary = netStr ? parseBrDecimal(netStr) : Math.max(0, grossSalary - deductions);

    const parsed = pessoalRowSchema.safeParse({
      year,
      month,
      employeeName,
      cpfMasked,
      roleTitle,
      bondType,
      department,
      grossSalary,
      deductions,
      netSalary,
    });
    if (!parsed.success) {
      throw new PntpImportValidationError(
        `Linha ${idx + 1} inválida em Pessoal: ${parsed.error.issues[0]?.message}`,
        400
      );
    }
    return parsed.data;
  });

  const importedCount = await prisma.$transaction(async (tx) => {
    for (const item of validatedPayroll) {
      const existing = await tx.staffPayroll.findFirst({
        where: {
          chamberId,
          year: item.year,
          month: item.month,
          employeeName: item.employeeName,
          cpfMasked: item.cpfMasked,
        },
        select: { id: true },
      });

      if (existing) {
        await tx.staffPayroll.update({
          where: { id: existing.id },
          data: {
            roleTitle: item.roleTitle,
            bondType: item.bondType,
            department: item.department,
            grossSalary: new Prisma.Decimal(item.grossSalary.toFixed(2)),
            deductions: new Prisma.Decimal(item.deductions.toFixed(2)),
            netSalary: new Prisma.Decimal(item.netSalary.toFixed(2)),
          },
        });
      } else {
        await tx.staffPayroll.create({
          data: {
            chamberId,
            year: item.year,
            month: item.month,
            employeeName: item.employeeName,
            cpfMasked: item.cpfMasked,
            roleTitle: item.roleTitle,
            bondType: item.bondType,
            department: item.department,
            grossSalary: new Prisma.Decimal(item.grossSalary.toFixed(2)),
            deductions: new Prisma.Decimal(item.deductions.toFixed(2)),
            netSalary: new Prisma.Decimal(item.netSalary.toFixed(2)),
          },
        });
      }
    }

    await markPntpCriteriaUpdated({ chamberId, codes: ["6.1"], updatedAt: now, tx });
    return validatedPayroll.length;
  });

  await createAuditLog({
    chamberId,
    userId: params.userId,
    userRole: params.userRole,
    action: "PNTP_IMPORT_PESSOAL",
    entityType: "StaffPayroll",
    entityId: `${chamberId}:pessoal`,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    payload: { importedCount, criteriaUpdated: ["6.1"] },
  });

  return { dataset: params.dataset, importedCount, criteriaUpdated: ["6.1"] };
}

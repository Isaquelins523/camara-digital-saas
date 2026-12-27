import crypto from "node:crypto";
import type { UserRole } from "@prisma/client";
import { z } from "zod";
import { assertChamberId, prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";

export const nonOccurrenceInputSchema = z.object({
  criterionCode: z.string().trim().min(1, "Código do critério é obrigatório."),
  referencePeriod: z
    .string()
    .trim()
    .regex(/^\d{4}(-\d{2})?$/, "Período deve estar no formato AAAA ou AAAA-MM."),
  year: z.coerce.number().int().min(2020).max(2100),
  justification: z
    .string()
    .trim()
    .min(15, "Informe justificativa formal detalhada (mínimo 15 caracteres)."),
});

export type NonOccurrenceInput = z.infer<typeof nonOccurrenceInputSchema>;

export class NonOccurrenceValidationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function declareNonOccurrence(params: {
  chamberId: string;
  userId: string;
  userRole: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
  input: NonOccurrenceInput;
}) {
  const chamberId = assertChamberId(params.chamberId);
  const parsed = nonOccurrenceInputSchema.parse(params.input);

  const criterion = await prisma.pntpCriterion.findUnique({
    where: {
      chamberId_code: {
        chamberId,
        code: parsed.criterionCode,
      },
    },
  });

  if (!criterion) {
    throw new NonOccurrenceValidationError(
      `Critério PNTP "${parsed.criterionCode}" não encontrado para esta Câmara.`,
      404
    );
  }

  // Bloqueia critérios essenciais e critérios que não admitem não ocorrência
  if (criterion.level === "ESSENTIAL" || !criterion.allowsNonOccurrence) {
    throw new NonOccurrenceValidationError(
      `Critério ${criterion.code} (${criterion.title}) não admite Declaração de Não Ocorrência conforme Cartilha PNTP 2026.`,
      400
    );
  }

  // Regra PNTP 2026: Bloquear uso indevido no PCA (8.6) quando houver licitações ou contratos no exercício
  if (criterion.code === "8.6") {
    const [procurementCount, contractCount] = await Promise.all([
      prisma.procurement.count({ where: { chamberId, year: parsed.year } }),
      prisma.contract.count({ where: { chamberId, year: parsed.year } }),
    ]);

    if (procurementCount > 0 || contractCount > 0) {
      throw new NonOccurrenceValidationError(
        `Declaração de Não Ocorrência bloqueada no critério 8.6 (PCA): existem ${procurementCount} licitação(ões) e ${contractCount} contrato(s) registrados no exercício ${parsed.year}.`,
        400
      );
    }
  }

  const declaredAt = new Date();
  const documentHash = crypto
    .createHash("sha256")
    .update(
      `${chamberId}:${criterion.code}:${parsed.referencePeriod}:${parsed.justification}:${declaredAt.toISOString()}`
    )
    .digest("hex");

  const declaration = await prisma.$transaction(async (tx) => {
    const created = await tx.nonOccurrenceDeclaration.upsert({
      where: {
        chamberId_criterionCode_referencePeriod: {
          chamberId,
          criterionCode: criterion.code,
          referencePeriod: parsed.referencePeriod,
        },
      },
      update: {
        year: parsed.year,
        justification: parsed.justification,
        declaredByUserId: params.userId,
        declaredAt,
        documentHash,
        isActive: true,
      },
      create: {
        chamberId,
        criterionId: criterion.id,
        criterionCode: criterion.code,
        referencePeriod: parsed.referencePeriod,
        year: parsed.year,
        justification: parsed.justification,
        declaredByUserId: params.userId,
        declaredAt,
        documentHash,
        isActive: true,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId,
      codes: [criterion.code],
      updatedAt: declaredAt,
      tx,
    });

    return created;
  });

  await createAuditLog({
    chamberId,
    userId: params.userId,
    userRole: params.userRole,
    action: "PNTP_NON_OCCURRENCE_DECLARED",
    entityType: "NonOccurrenceDeclaration",
    entityId: declaration.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    payload: {
      criterionCode: criterion.code,
      referencePeriod: parsed.referencePeriod,
      year: parsed.year,
      documentHash,
    },
  });

  return declaration;
}

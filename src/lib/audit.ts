import type { Prisma, UserRole } from "@prisma/client";
import { prisma, assertChamberId } from "./prisma";

export interface AuditLogInput {
  chamberId: string;
  userId?: string | null;
  userRole?: UserRole | null;
  action: string;
  entityType: string;
  entityId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  context?: Record<string, unknown>;
  payload?: Record<string, unknown>;
}

/**
 * Grava registro na Trilha de Auditoria Imutável (AuditLog — Regra nº 4 do AGENTS.md).
 * Jamais editar ou excluir registros de AuditLog.
 */
export async function createAuditLog(input: AuditLogInput) {
  const chamberId = assertChamberId(input.chamberId);

  return prisma.auditLog.create({
    data: {
      chamberId,
      userId: input.userId ?? null,
      userRole: input.userRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      contextJson: (input.context ?? undefined) as Prisma.InputJsonValue | undefined,
      payloadJson: (input.payload ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}

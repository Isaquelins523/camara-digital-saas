import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * Garante que toda consulta de negócio tenha chamberId válido (Isolamento SaaS Multi-Câmara).
 */
export function assertChamberId(chamberId: string | null | undefined): string {
  if (!chamberId || chamberId.trim().length === 0) {
    throw new Error("Isolamento SaaS violado: chamberId é obrigatório em toda operação.");
  }
  return chamberId;
}

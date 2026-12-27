import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { updateDriverSchema } from "@/lib/internal/fleet";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = updateDriverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para atualizar motorista.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.driver.findFirst({
    where: { id, chamberId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Motorista não encontrado." }, { status: 404 });
  }

  const updated = await prisma.driver.update({
    where: { id: existing.id },
    data: {
      name: parsed.data.name ?? existing.name,
      cnhCategory: parsed.data.cnhCategory?.trim().toUpperCase() ?? existing.cnhCategory,
      cnhExpiresAt: parsed.data.cnhExpiresAt ?? existing.cnhExpiresAt,
      isActive: parsed.data.isActive ?? existing.isActive,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "DRIVER_UPDATED",
    entityType: "Driver",
    entityId: updated.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      name: updated.name,
      changes: parsed.data,
    },
  });

  return NextResponse.json({ driver: updated });
}

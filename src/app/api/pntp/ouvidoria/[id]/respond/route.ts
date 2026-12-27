import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const respondSchema = z.object({
  status: z.enum(["IN_ANALYSIS", "RESPONDED", "ARCHIVED"]).default("RESPONDED"),
  responseText: z.string().trim().min(5, "Informe a resposta oficial (mín. 5 caracteres)."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("transparency:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = respondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const existing = await prisma.ombudsmanManifestation.findFirst({
    where: { id, chamberId: ctx.chamberId },
  });

  if (!existing) {
    return NextResponse.json(
      { error: "Manifestação de Ouvidoria não encontrada nesta Câmara." },
      { status: 404 }
    );
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.ombudsmanManifestation.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        responseText: parsed.data.responseText,
        respondedAt: now,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: ctx.chamberId,
      codes: ["14.1"],
      updatedAt: now,
      tx,
    });

    return item;
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "OMBUDSMAN_MANIFESTATION_RESPONDED",
    entityType: "OmbudsmanManifestation",
    entityId: updated.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    payload: {
      protocolNumber: updated.protocolNumber,
      status: updated.status,
    },
  });

  return NextResponse.json({ manifestation: updated });
}

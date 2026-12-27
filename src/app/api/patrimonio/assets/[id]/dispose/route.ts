import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { disposeAssetSchema } from "@/lib/internal/assets";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext("assets:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = disposeAssetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Motivo e ato/laudo/BO são obrigatórios para baixa patrimonial.",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const existing = await prisma.asset.findFirst({
    where: { id, chamberId },
  });

  if (!existing) {
    return NextResponse.json({ error: "Bem patrimonial não encontrado." }, { status: 404 });
  }

  if (existing.condition === "BAIXADO") {
    return NextResponse.json(
      { error: "Este bem já se encontra baixado." },
      { status: 409 }
    );
  }

  const now = new Date();
  const updated = await prisma.asset.update({
    where: { id: existing.id },
    data: {
      condition: "BAIXADO",
      disposalDate: now,
      disposalReason: parsed.data.disposalReason,
      disposalAct: parsed.data.disposalAct,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "ASSET_DISPOSED",
    entityType: "Asset",
    entityId: updated.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      tombamentoNumber: updated.tombamentoNumber,
      previousCondition: existing.condition,
      disposalDate: now.toISOString(),
      disposalReason: parsed.data.disposalReason,
      disposalAct: parsed.data.disposalAct,
    },
  });

  return NextResponse.json({
    asset: {
      ...updated,
      acquisitionValue: Number(updated.acquisitionValue),
      residualValue: Number(updated.residualValue),
      currentBookValue: Number(updated.currentBookValue),
    },
  });
}

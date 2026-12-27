import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { createDriverSchema, normalizeDriverCpf } from "@/lib/internal/fleet";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId } = ctx;
  const now = Date.now();

  const drivers = await prisma.driver.findMany({
    where: { chamberId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });

  return NextResponse.json({
    drivers: drivers.map((d) => ({
      ...d,
      isCnhExpired: d.cnhExpiresAt.getTime() < now,
    })),
  });
}

export async function POST(req: Request) {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { chamberId, session } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = createDriverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos para cadastro de motorista.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cnhNumber = parsed.data.cnhNumber.trim();
  const duplicate = await prisma.driver.findUnique({
    where: { chamberId_cnhNumber: { chamberId, cnhNumber } },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json(
      { error: `Já existe um motorista cadastrado com a CNH ${cnhNumber} nesta Câmara.` },
      { status: 409 }
    );
  }

  const cpfMasked = normalizeDriverCpf({
    cpf: parsed.data.cpf,
    cpfMasked: parsed.data.cpfMasked,
  });

  const driver = await prisma.driver.create({
    data: {
      chamberId,
      name: parsed.data.name,
      cpfMasked,
      cnhNumber,
      cnhCategory: parsed.data.cnhCategory.trim().toUpperCase(),
      cnhExpiresAt: parsed.data.cnhExpiresAt,
      isActive: parsed.data.isActive,
    },
  });

  await createAuditLog({
    chamberId,
    userId: session.userId,
    userRole: session.role,
    action: "DRIVER_CREATED",
    entityType: "Driver",
    entityId: driver.id,
    ipAddress: extractClientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    payload: {
      name: driver.name,
      cnhNumber: driver.cnhNumber,
      cnhCategory: driver.cnhCategory,
      cnhExpiresAt: driver.cnhExpiresAt.toISOString(),
    },
  });

  return NextResponse.json({ driver }, { status: 201 });
}

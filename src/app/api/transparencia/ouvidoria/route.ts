import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";

export const dynamic = "force-dynamic";

const createOmbudsmanSchema = z.object({
  type: z.enum(["RECLAMACAO", "SUGESTAO", "ELOGIO", "DENUNCIA", "SOLICITACAO"]),
  isAnonymous: z.boolean().default(false),
  citizenName: z.string().trim().optional().nullable(),
  citizenEmail: z.string().trim().email("E-mail inválido.").optional().nullable().or(z.literal("")),
  subject: z.string().trim().min(5, "Informe o assunto (mín. 5 caracteres)."),
  description: z.string().trim().min(10, "Descreva a manifestação (mín. 10 caracteres)."),
});

export async function GET(request: NextRequest) {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json(
      { error: "Câmara Municipal não encontrada ou inativa." },
      { status: 404 }
    );
  }

  const protocol = request.nextUrl.searchParams.get("protocol")?.trim().toUpperCase();

  if (protocol) {
    const item = await prisma.ombudsmanManifestation.findUnique({
      where: {
        chamberId_protocolNumber: {
          chamberId: chamber.id,
          protocolNumber: protocol,
        },
      },
      select: {
        protocolNumber: true,
        type: true,
        isAnonymous: true,
        subject: true,
        status: true,
        responseText: true,
        respondedAt: true,
        createdAt: true,
      },
    });

    if (!item) {
      return NextResponse.json(
        { error: `Protocolo de Ouvidoria "${protocol}" não encontrado nesta Câmara.` },
        { status: 404 }
      );
    }

    return NextResponse.json({ chamberId: chamber.id, manifestation: item });
  }

  const [total, responded, pending] = await Promise.all([
    prisma.ombudsmanManifestation.count({ where: { chamberId: chamber.id } }),
    prisma.ombudsmanManifestation.count({
      where: { chamberId: chamber.id, status: "RESPONDED" },
    }),
    prisma.ombudsmanManifestation.count({
      where: { chamberId: chamber.id, status: { in: ["RECEIVED", "IN_ANALYSIS"] } },
    }),
  ]);

  return NextResponse.json({
    chamberId: chamber.id,
    channel: "OUVIDORIA",
    stats: { total, responded, pending },
  });
}

export async function POST(request: NextRequest) {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json(
      { error: "Câmara Municipal não encontrada ou inativa." },
      { status: 404 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = createOmbudsmanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  if (!parsed.data.isAnonymous && (!parsed.data.citizenName || parsed.data.citizenName.length < 3)) {
    return NextResponse.json(
      { error: "Informe seu nome ou marque o envio como manifestação anônima." },
      { status: 400 }
    );
  }

  const now = new Date();
  const year = now.getUTCFullYear();

  const created = await prisma.$transaction(async (tx) => {
    const prefix = `OUV-${year}-`;
    const latest = await tx.ombudsmanManifestation.findFirst({
      where: {
        chamberId: chamber.id,
        protocolNumber: { startsWith: prefix },
      },
      orderBy: { protocolNumber: "desc" },
      select: { protocolNumber: true },
    });

    const lastSeq = latest ? Number(latest.protocolNumber.slice(prefix.length)) || 0 : 0;
    const protocolNumber = `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;

    const item = await tx.ombudsmanManifestation.create({
      data: {
        chamberId: chamber.id,
        protocolNumber,
        type: parsed.data.type,
        isAnonymous: parsed.data.isAnonymous,
        citizenName: parsed.data.isAnonymous ? null : parsed.data.citizenName ?? null,
        citizenEmail:
          parsed.data.isAnonymous || !parsed.data.citizenEmail ? null : parsed.data.citizenEmail,
        subject: parsed.data.subject,
        description: parsed.data.description,
        status: "RECEIVED",
      },
      select: {
        id: true,
        protocolNumber: true,
        type: true,
        isAnonymous: true,
        subject: true,
        status: true,
        createdAt: true,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: chamber.id,
      codes: ["14.1"],
      updatedAt: now,
      tx,
    });

    return item;
  });

  return NextResponse.json(
    {
      chamberId: chamber.id,
      channel: "OUVIDORIA",
      manifestation: created,
    },
    { status: 201 }
  );
}

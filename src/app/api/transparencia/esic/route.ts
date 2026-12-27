import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { maskCpf } from "@/lib/format";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";

export const dynamic = "force-dynamic";

const createEsicSchema = z.object({
  requesterName: z.string().trim().min(3, "Informe seu nome completo."),
  requesterEmail: z.string().trim().email("Informe um e-mail válido."),
  cpf: z.string().trim().min(11, "Informe um CPF válido (11 dígitos)."),
  subject: z.string().trim().min(5, "Informe o assunto do pedido (mín. 5 caracteres)."),
  description: z
    .string()
    .trim()
    .min(10, "Descreva a informação pública solicitada (mín. 10 caracteres)."),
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
    const item = await prisma.esicRequest.findUnique({
      where: {
        chamberId_protocolNumber: {
          chamberId: chamber.id,
          protocolNumber: protocol,
        },
      },
      select: {
        protocolNumber: true,
        requesterCpfMasked: true,
        subject: true,
        status: true,
        responseText: true,
        dueDate: true,
        respondedAt: true,
        createdAt: true,
      },
    });

    if (!item) {
      return NextResponse.json(
        { error: `Protocolo e-SIC "${protocol}" não encontrado nesta Câmara.` },
        { status: 404 }
      );
    }

    return NextResponse.json({ chamberId: chamber.id, request: item });
  }

  // Sem protocolo informado: retorna apenas estatísticas agregadas (jamais expor PII de outros cidadãos)
  const [total, answered, open] = await Promise.all([
    prisma.esicRequest.count({ where: { chamberId: chamber.id } }),
    prisma.esicRequest.count({
      where: { chamberId: chamber.id, status: { in: ["ANSWERED", "CLOSED"] } },
    }),
    prisma.esicRequest.count({
      where: { chamberId: chamber.id, status: { in: ["OPEN", "IN_PROGRESS", "EXTENDED"] } },
    }),
  ]);

  return NextResponse.json({
    chamberId: chamber.id,
    channel: "ESIC",
    stats: { total, answered, open },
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

  const parsed = createEsicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const digits = parsed.data.cpf.replace(/\D/g, "");
  if (digits.length !== 11) {
    return NextResponse.json(
      { error: "CPF inválido: informe exatamente 11 dígitos." },
      { status: 400 }
    );
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const dueDate = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000);
  const maskedCpf = maskCpf(digits);

  const created = await prisma.$transaction(async (tx) => {
    const prefix = `ESIC-${year}-`;
    const latest = await tx.esicRequest.findFirst({
      where: {
        chamberId: chamber.id,
        protocolNumber: { startsWith: prefix },
      },
      orderBy: { protocolNumber: "desc" },
      select: { protocolNumber: true },
    });

    const lastSeq = latest ? Number(latest.protocolNumber.slice(prefix.length)) || 0 : 0;
    const protocolNumber = `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;

    const req = await tx.esicRequest.create({
      data: {
        chamberId: chamber.id,
        protocolNumber,
        requesterName: parsed.data.requesterName,
        requesterEmail: parsed.data.requesterEmail,
        requesterCpfMasked: maskedCpf,
        subject: parsed.data.subject,
        description: parsed.data.description,
        status: "OPEN",
        dueDate,
      },
      select: {
        id: true,
        protocolNumber: true,
        requesterCpfMasked: true,
        subject: true,
        status: true,
        dueDate: true,
        createdAt: true,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: chamber.id,
      codes: ["12.1"],
      updatedAt: now,
      tx,
    });

    return req;
  });

  return NextResponse.json(
    {
      chamberId: chamber.id,
      channel: "ESIC",
      request: created,
    },
    { status: 201 }
  );
}

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { extractClientIp, getCurrentChamber } from "@/lib/tenant";
import { maskCpf } from "@/lib/format";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const createEsicSchema = z.object({
  requesterName: z
    .string()
    .trim()
    .min(3, "Informe seu nome completo.")
    .max(150, "O nome deve ter no máximo 150 caracteres."),
  requesterEmail: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .max(200, "O e-mail deve ter no máximo 200 caracteres."),
  cpf: z
    .string()
    .trim()
    .min(11, "Informe um CPF válido (11 dígitos).")
    .max(20, "CPF inválido."),
  subject: z
    .string()
    .trim()
    .min(5, "Informe o assunto do pedido (mín. 5 caracteres).")
    .max(200, "O assunto deve ter no máximo 200 caracteres."),
  description: z
    .string()
    .trim()
    .min(10, "Descreva a informação pública solicitada (mín. 10 caracteres).")
    .max(4000, "A descrição deve ter no máximo 4000 caracteres."),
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
    const ipAddress = extractClientIp(request.headers);
    const rateLimit = checkRateLimit({
      key: `esic:lookup:ip:${ipAddress}`,
      limit: 20,
      windowMs: 10 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            "Muitas consultas de protocolo. Aguarde alguns minutos e tente novamente.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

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

  const ipAddress = extractClientIp(request.headers);
  const rateLimit = checkRateLimit({
    key: `esic:create:ip:${ipAddress}`,
    limit: 8,
    windowMs: 10 * 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Muitas solicitações enviadas. Aguarde alguns minutos e tente novamente.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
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

    const seqPart = latest?.protocolNumber.slice(prefix.length).split("-")[0];
    const lastSeq = seqPart ? Number(seqPart) || 0 : 0;
    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const protocolNumber = `${prefix}${String(lastSeq + 1).padStart(4, "0")}-${suffix}`;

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

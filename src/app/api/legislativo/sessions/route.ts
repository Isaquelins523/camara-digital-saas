import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SessionType } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

const createSessionSchema = z.object({
  type: z.nativeEnum(SessionType).default("ORDINARY"),
  title: z.string().trim().min(5).max(200),
  scheduledAt: z.string().datetime(),
  youtubeStreamUrl: z.string().trim().url().nullable().optional(),
  deliverAgendaNow: z.boolean().optional(),
});

export async function GET() {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const [sessions, config] = await Promise.all([
    prisma.legislativeSession.findMany({
      where: { chamberId: ctx.chamberId },
      orderBy: { scheduledAt: "desc" },
      include: {
        agendaItems: {
          orderBy: { orderIndex: "asc" },
          include: {
            proposition: {
              select: {
                id: true,
                protocolNumber: true,
                number: true,
                year: true,
                type: true,
                summary: true,
                status: true,
                quorumType: true,
                requiredTurns: true,
                completedTurns: true,
              },
            },
            amendment: {
              select: { id: true, number: true, type: true, summary: true, status: true },
            },
          },
        },
        minutes: true,
      },
    }),
    getChamberRegimentConfig(ctx.chamberId),
  ]);

  return NextResponse.json({ sessions, config });
}

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("legislative:agenda_manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = createSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para sessão." },
      { status: 400 }
    );
  }

  const scheduledAt = new Date(parsed.data.scheduledAt);
  const year = scheduledAt.getUTCFullYear();

  const lastSession = await prisma.legislativeSession.findFirst({
    where: {
      chamberId: ctx.chamberId,
      type: parsed.data.type,
      year,
    },
    orderBy: { number: "desc" },
    select: { number: true },
  });

  const nextNumber = (lastSession?.number ?? 0) + 1;
  const now = new Date();

  const session = await prisma.legislativeSession.create({
    data: {
      chamberId: ctx.chamberId,
      number: nextNumber,
      year,
      type: parsed.data.type,
      title: parsed.data.title,
      scheduledAt,
      status: "SCHEDULED",
      currentPhase: "PEQUENO_EXPEDIENTE",
      youtubeStreamUrl: parsed.data.youtubeStreamUrl ?? null,
      agendaDeliveredAt: parsed.data.deliverAgendaNow ? now : null,
    },
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "LEGISLATIVE_SESSION_SCHEDULED",
    entityType: "LegislativeSession",
    entityId: session.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      number: nextNumber,
      year,
      type: parsed.data.type,
      scheduledAt: scheduledAt.toISOString(),
    },
  });

  return NextResponse.json({ session }, { status: 201 });
}

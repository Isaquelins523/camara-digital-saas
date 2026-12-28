import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { extractClientIp, getCurrentChamber } from "@/lib/tenant";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const surveySchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  easeOfUse: z.coerce.number().int().min(1).max(5),
  dataQuality: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(600).optional().nullable(),
});

export async function GET() {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json(
      { error: "Câmara Municipal não encontrada ou inativa." },
      { status: 404 }
    );
  }

  const surveys = await prisma.satisfactionSurvey.findMany({
    where: { chamberId: chamber.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const count = surveys.length;
  const avgRating = count ? surveys.reduce((a, b) => a + b.rating, 0) / count : 0;
  const avgEase = count ? surveys.reduce((a, b) => a + b.easeOfUse, 0) / count : 0;
  const avgQuality = count ? surveys.reduce((a, b) => a + b.dataQuality, 0) / count : 0;

  return NextResponse.json({
    chamberId: chamber.id,
    count,
    averages: {
      rating: Number(avgRating.toFixed(2)),
      easeOfUse: Number(avgEase.toFixed(2)),
      dataQuality: Number(avgQuality.toFixed(2)),
    },
    recentComments: surveys
      .filter((s) => Boolean(s.comment))
      .slice(0, 10)
      .map((s) => ({
        id: s.id,
        year: s.year,
        rating: s.rating,
        comment: s.comment,
        createdAt: s.createdAt,
      })),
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
    key: `pesquisa:create:ip:${ipAddress}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Limite de envios de avaliação atingido. Tente novamente em alguns minutos.",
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

  const parsed = surveySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Avaliação inválida." },
      { status: 400 }
    );
  }

  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const survey = await tx.satisfactionSurvey.create({
      data: {
        chamberId: chamber.id,
        year: now.getUTCFullYear(),
        rating: parsed.data.rating,
        easeOfUse: parsed.data.easeOfUse,
        dataQuality: parsed.data.dataQuality,
        comment: parsed.data.comment || null,
      },
    });

    await markPntpCriteriaUpdated({
      chamberId: chamber.id,
      codes: ["15.1"],
      updatedAt: now,
      tx,
    });

    return survey;
  });

  return NextResponse.json({ chamberId: chamber.id, survey: created }, { status: 201 });
}

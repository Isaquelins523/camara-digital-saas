import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

export async function GET() {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const [config, committees] = await Promise.all([
    getChamberRegimentConfig(ctx.chamberId),
    prisma.committee.findMany({
      where: { chamberId: ctx.chamberId, isActive: true },
      orderBy: [{ isMandatoryFirst: "desc" }, { orderIndex: "asc" }],
      include: {
        members: {
          where: { isActive: true },
          include: {
            councilor: {
              select: {
                id: true,
                parliamentaryName: true,
                party: true,
                boardRole: true,
              },
            },
          },
          orderBy: { role: "asc" },
        },
        reviews: {
          orderBy: { createdAt: "desc" },
          include: {
            proposition: {
              select: {
                id: true,
                protocolNumber: true,
                number: true,
                year: true,
                type: true,
                regime: true,
                status: true,
                summary: true,
              },
            },
            rapporteur: {
              select: { id: true, parliamentaryName: true, party: true },
            },
            memberVotes: {
              include: {
                councilor: {
                  select: { id: true, parliamentaryName: true, party: true },
                },
              },
              orderBy: { votedAt: "asc" },
            },
          },
        },
      },
    }),
  ]);

  const enriched = committees.map((committee) => ({
    ...committee,
    members: committee.members.map((m) => ({
      ...m,
      dismissalEligibleArt46:
        m.consecutiveAbsences >= config.committeeAbsenceDismissalConsecutive ||
        m.intercalatedAbsences >= config.committeeAbsenceDismissalIntercalated,
    })),
  }));

  return NextResponse.json({ committees: enriched, config });
}

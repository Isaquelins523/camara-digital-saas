import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const minutes = await prisma.sessionMinutes.findMany({
    where: { chamberId: ctx.chamberId },
    orderBy: [{ year: "desc" }, { minutesNumber: "desc" }],
    include: {
      session: {
        select: {
          id: true,
          number: true,
          year: true,
          type: true,
          title: true,
          scheduledAt: true,
          status: true,
        },
      },
      finalizedByUser: {
        select: { id: true, name: true, role: true },
      },
    },
  });

  return NextResponse.json({ minutes });
}

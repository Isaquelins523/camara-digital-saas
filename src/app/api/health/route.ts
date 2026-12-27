import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [chamberCount, userCount] = await Promise.all([
      prisma.chamber.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isActive: true } }),
    ]);

    return NextResponse.json(
      {
        status: "ok",
        service: "camara-digital-saas",
        database: "connected",
        chambers: chamberCount,
        activeUsers: userCount,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[health] database check failed:", error);
    return NextResponse.json(
      {
        status: "error",
        service: "camara-digital-saas",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}

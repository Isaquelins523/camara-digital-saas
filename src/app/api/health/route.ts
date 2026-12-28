import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const uptimeSeconds = Math.floor(process.uptime());

  try {
    const startMs = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Math.max(0, Math.round(performance.now() - startMs));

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
        dbLatencyMs,
        uptimeSeconds,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error) {
    logError("health.database_check_failed", { error });
    return NextResponse.json(
      {
        status: "error",
        service: "camara-digital-saas",
        database: "disconnected",
        uptimeSeconds,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}

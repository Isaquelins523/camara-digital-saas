import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { captureServerError, logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { getUploadsDir } from "@/lib/uploads";

export const dynamic = "force-dynamic";

interface LastBackupStatus {
  status: "OK" | "ERROR";
  finishedAt: string;
  dumpFile: string | null;
  uploadsFile: string | null;
  dumpSizeMb: number | null;
  uploadsSizeMb: number | null;
  sha256: string | null;
  message: string | null;
}

function roundMb(bytes: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((bytes / (1024 * 1024)) * factor) / factor;
}

function normalizeOptionalQueryParam(value: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function computeUploadsStats(): Promise<{ totalFiles: number; totalSizeMb: number }> {
  const rootDir = path.resolve(getUploadsDir());

  let rootStat;
  try {
    rootStat = await fs.lstat(rootDir);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT" || err.code === "ENOTDIR") {
      return { totalFiles: 0, totalSizeMb: 0 };
    }
    throw error;
  }

  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    return { totalFiles: 0, totalSizeMb: 0 };
  }

  let totalFiles = 0;
  let totalBytes = 0;

  async function walk(currentDir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT" || err.code === "ENOTDIR") {
        return;
      }
      throw error;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }

      const fullPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        if (entry.name === ".system") {
          continue;
        }
        await walk(fullPath);
        continue;
      }

      if (entry.isFile()) {
        if (entry.name.startsWith(".tmp-")) {
          continue;
        }

        try {
          const stat = await fs.lstat(fullPath);
          if (!stat.isSymbolicLink() && stat.isFile()) {
            totalFiles += 1;
            totalBytes += stat.size;
          }
        } catch (error) {
          const err = error as NodeJS.ErrnoException;
          if (err.code === "ENOENT" || err.code === "ENOTDIR") {
            continue;
          }
          throw error;
        }
      }
    }
  }

  await walk(rootDir);

  return {
    totalFiles,
    totalSizeMb: roundMb(totalBytes, 2),
  };
}

async function readLastBackupStatus(): Promise<LastBackupStatus | null> {
  const statusPath = path.join(path.resolve(getUploadsDir()), ".system", "last-backup.json");

  try {
    const raw = await fs.readFile(statusPath, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const status = parsed.status === "OK" || parsed.status === "ERROR" ? parsed.status : null;
    const finishedAt =
      typeof parsed.finishedAt === "string" && parsed.finishedAt.trim().length > 0
        ? parsed.finishedAt.trim()
        : null;

    if (!status || !finishedAt) {
      return null;
    }

    const toNullableString = (val: unknown): string | null =>
      typeof val === "string" && val.trim().length > 0 ? val.trim() : null;

    const toNullableNumber = (val: unknown): number | null => {
      if (typeof val === "number" && Number.isFinite(val)) return val;
      if (typeof val === "string" && val.trim().length > 0) {
        const n = Number(val);
        return Number.isFinite(n) ? n : null;
      }
      return null;
    };

    return {
      status,
      finishedAt,
      dumpFile: toNullableString(parsed.dumpFile),
      uploadsFile: toNullableString(parsed.uploadsFile),
      dumpSizeMb: toNullableNumber(parsed.dumpSizeMb),
      uploadsSizeMb: toNullableNumber(parsed.uploadsSizeMb),
      sha256: toNullableString(parsed.sha256),
      message: toNullableString(parsed.message),
    };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const requestId = request.headers.get("x-request-id");
  let userId: string | null = null;
  let chamberId: string | null = null;

  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { error: "Autenticação obrigatória." },
        { status: 401 }
      );
    }

    userId = session.userId;
    chamberId = session.chamberId;

    if (session.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao Super Administrador da plataforma." },
        { status: 403 }
      );
    }

    const { searchParams } = request.nextUrl;
    const resolvedParam = normalizeOptionalQueryParam(searchParams.get("resolved"));
    const sourceParam = normalizeOptionalQueryParam(searchParams.get("source"));
    const chamberIdParam = normalizeOptionalQueryParam(searchParams.get("chamberId"));
    const actionParam = normalizeOptionalQueryParam(searchParams.get("action"));

    const errorWhere: Prisma.SystemErrorEventWhereInput = {};
    if (resolvedParam === "true") {
      errorWhere.resolved = true;
    } else if (resolvedParam === "false") {
      errorWhere.resolved = false;
    }

    if (sourceParam === "SERVER" || sourceParam === "CLIENT") {
      errorWhere.source = sourceParam;
    }

    const auditWhere: Prisma.AuditLogWhereInput = {};
    if (chamberIdParam) {
      auditWhere.chamberId = chamberIdParam;
    }
    if (actionParam) {
      auditWhere.action = {
        contains: actionParam,
        mode: "insensitive",
      };
    }

    const mem = process.memoryUsage();
    const runtime = {
      uptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
      memoryRssMb: roundMb(mem.rss, 1),
      memoryHeapUsedMb: roundMb(mem.heapUsed, 1),
      memoryHeapTotalMb: roundMb(mem.heapTotal, 1),
    };

    const pingStart = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Math.max(0, Math.round(performance.now() - pingStart));

    const [
      dbSizeRows,
      dbConnRows,
      chambersTotal,
      chambersActive,
      usersActive,
      sessionsActive,
      uploads,
      lastBackup,
      errors,
      auditLogs,
      chambers,
    ] = await Promise.all([
      prisma.$queryRaw<Array<{ size_bytes: number | bigint | null }>>`
        SELECT pg_database_size(current_database())::float8 AS size_bytes
      `,
      prisma.$queryRaw<Array<{ active_connections: number | bigint | null }>>`
        SELECT count(*)::int AS active_connections
        FROM pg_stat_activity
        WHERE datname = current_database()
      `,
      prisma.chamber.count(),
      prisma.chamber.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isActive: true } }),
      prisma.userSession.count({
        where: {
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
      computeUploadsStats(),
      readLastBackupStatus(),
      prisma.systemErrorEvent.findMany({
        where: errorWhere,
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          source: true,
          requestId: true,
          chamberId: true,
          chamber: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          userId: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          route: true,
          statusCode: true,
          errorName: true,
          message: true,
          stack: true,
          digest: true,
          userAgent: true,
          resolved: true,
          resolvedAt: true,
          resolvedByUserId: true,
          createdAt: true,
        },
      }),
      prisma.auditLog.findMany({
        where: auditWhere,
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          chamberId: true,
          chamber: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          userId: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          userRole: true,
          action: true,
          entityType: true,
          entityId: true,
          ipAddress: true,
          createdAt: true,
        },
      }),
      prisma.chamber.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      }),
    ]);

    const sizeBytes = Number(dbSizeRows[0]?.size_bytes ?? 0);
    const activeConnections = Number(dbConnRows[0]?.active_connections ?? 0);

    return NextResponse.json(
      {
        runtime,
        database: {
          status: "connected" as const,
          latencyMs,
          sizeMb: Number.isFinite(sizeBytes) ? roundMb(sizeBytes, 1) : 0,
          activeConnections: Number.isFinite(activeConnections) ? activeConnections : 0,
          chambersTotal,
          chambersActive,
          usersActive,
          sessionsActive,
        },
        uploads,
        lastBackup,
        errors: errors.map((item) => ({
          ...item,
          resolvedAt: item.resolvedAt ? item.resolvedAt.toISOString() : null,
          createdAt: item.createdAt.toISOString(),
        })),
        auditLogs: auditLogs.map((log) => ({
          ...log,
          createdAt: log.createdAt.toISOString(),
        })),
        chambers,
      },
      { status: 200 }
    );
  } catch (error) {
    logError("api.admin.observability.get_failed", {
      requestId,
      userId,
      chamberId,
      error,
    });
    await captureServerError({
      requestId,
      chamberId,
      userId,
      route: "/api/admin/observability",
      statusCode: 500,
      error,
    });
    return NextResponse.json(
      { error: "Erro interno ao coletar métricas de observabilidade." },
      { status: 500 }
    );
  }
}

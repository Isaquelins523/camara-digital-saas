import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import { prisma } from "@/lib/prisma";
import { resetRateLimiterForTests } from "@/lib/rate-limit";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
} from "@/lib/tenant-edge";

const mockState = {
  cookieToken: null as string | null,
  requestHeaders: new Headers(),
};

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && mockState.cookieToken
        ? { name, value: mockState.cookieToken }
        : undefined,
  }),
  headers: async () => mockState.requestHeaders,
}));

import { createUserSession, hashPassword } from "@/lib/auth";
import {
  captureServerError,
  sanitizeLogContext,
  sanitizeSensitiveText,
} from "@/lib/logger";
import { middleware } from "@/middleware";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as clientErrorPost } from "@/app/api/observability/client-error/route";
import { GET as adminObservabilityGet } from "@/app/api/admin/observability/route";
import { PATCH as adminObservabilityErrorPatch } from "@/app/api/admin/observability/errors/[id]/route";

const OBS_CHAMBER_SLUG = "qa-observability-test";

function setContext(slug: string, token: string | null, ip = "198.51.100.50") {
  mockState.cookieToken = token;
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
    "x-real-ip": ip,
  });
}

describe("Observabilidade Enxuta — Health, Logger LGPD, Erros, RBAC & Middleware", () => {
  let chamberId = "";
  let superAdminId = "";
  let superAdminToken = "";
  let chamberAdminToken = "";
  let councilorToken = "";

  let originalUploadsDir: string | undefined;
  let tempUploadsDir = "";

  const createdErrorIds: string[] = [];
  const createdAuditLogIds: string[] = [];

  beforeAll(async () => {
    resetRateLimiterForTests();
    originalUploadsDir = process.env.UPLOADS_DIR;

    await prisma.chamber.deleteMany({
      where: { slug: OBS_CHAMBER_SLUG },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: OBS_CHAMBER_SLUG,
        name: "Câmara QA Observabilidade",
        officialName: "Poder Legislativo QA Observabilidade",
        cnpj: "66.666.666/0001-66",
        municipality: "Angical QA",
        state: "PI",
        address: "Praça da Observabilidade, 100",
        phone: "(86) 3666-0000",
        email: "contato@qa-observability.pi.gov.br",
        dpoName: "DPO QA Obs",
        dpoEmail: "dpo@qa-observability.pi.gov.br",
        isActive: true,
      },
    });
    chamberId = chamber.id;

    const passwordHash = await hashPassword("ObsQaPass@2026");

    const superUser = await prisma.user.create({
      data: {
        chamberId,
        email: "super@qa-observability.pi.gov.br",
        name: "Super Admin QA Obs",
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    superAdminId = superUser.id;

    const chamberAdminUser = await prisma.user.create({
      data: {
        chamberId,
        email: "admin@qa-observability.pi.gov.br",
        name: "Admin Câmara QA Obs",
        passwordHash,
        role: "CHAMBER_ADMIN",
        isActive: true,
      },
    });

    const councilorUser = await prisma.user.create({
      data: {
        chamberId,
        email: "vereador@qa-observability.pi.gov.br",
        name: "Vereador QA Obs",
        passwordHash,
        role: "COUNCILOR",
        isActive: true,
      },
    });

    superAdminToken = (
      await createUserSession({
        payload: {
          userId: superUser.id,
          chamberId,
          chamberSlug: OBS_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "SUPER_ADMIN",
          name: superUser.name,
          email: superUser.email,
          councilorId: null,
        },
      })
    ).token;

    chamberAdminToken = (
      await createUserSession({
        payload: {
          userId: chamberAdminUser.id,
          chamberId,
          chamberSlug: OBS_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "CHAMBER_ADMIN",
          name: chamberAdminUser.name,
          email: chamberAdminUser.email,
          councilorId: null,
        },
      })
    ).token;

    councilorToken = (
      await createUserSession({
        payload: {
          userId: councilorUser.id,
          chamberId,
          chamberSlug: OBS_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "COUNCILOR",
          name: councilorUser.name,
          email: councilorUser.email,
          councilorId: null,
        },
      })
    ).token;
  });

  beforeEach(() => {
    resetRateLimiterForTests();
    setContext(OBS_CHAMBER_SLUG, null, "198.51.100.50");
  });

  afterEach(() => {
    resetRateLimiterForTests();
    if (originalUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR;
    } else {
      process.env.UPLOADS_DIR = originalUploadsDir;
    }
  });

  afterAll(async () => {
    resetRateLimiterForTests();
    if (originalUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR;
    } else {
      process.env.UPLOADS_DIR = originalUploadsDir;
    }

    if (tempUploadsDir) {
      await fs.rm(tempUploadsDir, { recursive: true, force: true }).catch(() => {});
    }

    if (createdAuditLogIds.length > 0 || chamberId) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            ...(createdAuditLogIds.length > 0
              ? [{ id: { in: createdAuditLogIds } }]
              : []),
            ...(chamberId ? [{ chamberId }] : []),
          ],
        },
      });
    }

    if (createdErrorIds.length > 0 || chamberId) {
      await prisma.systemErrorEvent.deleteMany({
        where: {
          OR: [
            ...(createdErrorIds.length > 0 ? [{ id: { in: createdErrorIds } }] : []),
            ...(chamberId ? [{ chamberId }] : []),
          ],
        },
      });
    }

    if (chamberId) {
      await prisma.chamber.deleteMany({
        where: { id: chamberId },
      });
    }

    await prisma.$disconnect();
  });

  it("1. GET /api/health retorna 200 com campos legados + dbLatencyMs e uptimeSeconds", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.service).toBe("camara-digital-saas");
    expect(body.database).toBe("connected");
    expect(typeof body.chambers).toBe("number");
    expect(body.chambers).toBeGreaterThanOrEqual(1);
    expect(typeof body.activeUsers).toBe("number");
    expect(body.activeUsers).toBeGreaterThanOrEqual(2);
    expect(typeof body.dbLatencyMs).toBe("number");
    expect(body.dbLatencyMs).toBeGreaterThanOrEqual(0);
    expect(typeof body.uptimeSeconds).toBe("number");
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("2. sanitizeSensitiveText e sanitizeLogContext mascaram CPF, JWT, Bearer, URI PostgreSQL e senhas/PINs preservando timestamps", () => {
    const fakeJwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJ1LTEifQ.sigAbc123";
    const timestamp13 = "1766934864000";

    const rawText = [
      "CPF formatado: 123.456.789-01",
      "CPF sem mascara: 98765432100",
      `Timestamp ms: ${timestamp13}`,
      `Authorization: Bearer tokensecreto_xyz123`,
      `JWT: ${fakeJwt}`,
      "DB: postgresql://camara:Senh4Sup3rF0rte@camara-postgres:5432/camara_digital",
      'Payload {"password": "MinhaSenha@123", "pin": "4321"} senha=Segredo99',
    ].join(" | ");

    const sanitized = sanitizeSensitiveText(rawText);

    expect(sanitized).not.toContain("123.456.789-01");
    expect(sanitized).not.toContain("98765432100");
    expect(sanitized).toContain("***.***.***-**");
    expect(sanitized).toContain(timestamp13);
    expect(sanitized).not.toContain("tokensecreto_xyz123");
    expect(sanitized).toContain("Bearer [REDACTED]");
    expect(sanitized).not.toContain(fakeJwt);
    expect(sanitized).toContain("[JWT_REDACTED]");
    expect(sanitized).not.toContain("Senh4Sup3rF0rte");
    expect(sanitized).toContain("postgresql://camara:[REDACTED]@camara-postgres:5432");
    expect(sanitized).not.toContain("MinhaSenha@123");
    expect(sanitized).not.toContain("4321");
    expect(sanitized).not.toContain("Segredo99");
    expect(sanitizeSensitiveText("")).toBe("");

    const ctx = sanitizeLogContext({
      password: "abc",
      pinHash: "hash123",
      cpf: "12345678901",
      note: "Bearer token_abc CPF 111.222.333-44",
    });
    expect(ctx?.password).toBe("[REDACTED]");
    expect(ctx?.pinHash).toBe("[REDACTED]");
    expect(ctx?.cpf).toBe("[REDACTED]");
    expect(ctx?.note).toBe("Bearer [REDACTED] CPF ***.***.***-**");
  });

  it("3. captureServerError persiste SystemErrorEvent SERVER sanitizado e nunca lança exceção se o Prisma falhar", async () => {
    const err = new Error(
      "Falha ao conectar postgresql://camara:Secr3tDB@localhost:5432/db para CPF 123.456.789-01 com Bearer my_secret_token"
    );
    err.name = "DatabaseLeakTestError";

    const id = await captureServerError({
      requestId: "req-server-qa-001",
      chamberId,
      userId: superAdminId,
      route: "/api/teste/server-error",
      statusCode: 500,
      error: err,
      metadata: {
        password: "should-be-redacted",
        token: "eyJhbGciOiJIUzI1NiJ9.eyJhIjoxfQ.abc",
      },
    });

    expect(typeof id).toBe("string");
    if (id) createdErrorIds.push(id);

    const saved = await prisma.systemErrorEvent.findUniqueOrThrow({
      where: { id: id! },
    });
    expect(saved.source).toBe("SERVER");
    expect(saved.requestId).toBe("req-server-qa-001");
    expect(saved.statusCode).toBe(500);
    expect(saved.message).not.toContain("Secr3tDB");
    expect(saved.message).not.toContain("123.456.789-01");
    expect(saved.message).not.toContain("my_secret_token");
    expect(saved.message).toContain("***.***.***-**");
    expect(saved.message).toContain("Bearer [REDACTED]");
    expect(JSON.stringify(saved.metadataJson)).not.toContain("should-be-redacted");

    // Resiliência: nunca lança exceção se o banco falhar
    const delegate = prisma.systemErrorEvent;
    const originalCreate = delegate.create;
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      (delegate as unknown as { create: unknown }).create = vi
        .fn()
        .mockRejectedValueOnce(new Error("PostgreSQL connection refused"));

      const fallbackId = await captureServerError({
        requestId: "req-server-qa-fail",
        route: "/api/teste/fail",
        error: new Error("Original error"),
      });

      expect(fallbackId).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalled();
    } finally {
      (delegate as unknown as { create: typeof originalCreate }).create = originalCreate;
      consoleErrorSpy.mockRestore();
    }
  });

  it("4. POST /api/observability/client-error grava evento CLIENT sanitizado (201) e aplica rate limit (429 após 15 req/min)", async () => {
    const rateLimitIp = "198.51.100.77";
    setContext(OBS_CHAMBER_SLUG, null, rateLimitIp);

    const invalidRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.76",
        },
        body: JSON.stringify({ message: "", pathname: "/dashboard" }),
      })
    );
    expect(invalidRes.status).toBe(400);

    const firstRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": rateLimitIp,
          "x-request-id": "req-client-qa-001",
        },
        body: JSON.stringify({
          message:
            "Erro no navegador CPF 12345678901 JWT eyJhbGciOiJIUzI1NiJ9.eyJzIjoxfQ.sig",
          stack: "Error: falha\n  at Comp Bearer abc_client_token",
          pathname: "/dashboard/admin/observabilidade",
          digest: "DIGEST-QA-01",
          userAgent: "Vitest/QA CPF 123.456.789-01",
        }),
      })
    );
    expect(firstRes.status).toBe(201);
    const firstBody = await firstRes.json();
    expect(typeof firstBody.id).toBe("string");
    createdErrorIds.push(firstBody.id);

    const savedClient = await prisma.systemErrorEvent.findUniqueOrThrow({
      where: { id: firstBody.id },
    });
    expect(savedClient.source).toBe("CLIENT");
    expect(savedClient.chamberId).toBe(chamberId);
    expect(savedClient.requestId).toBe("req-client-qa-001");
    expect(savedClient.ipAddress).toBe(rateLimitIp);
    expect(savedClient.message).not.toContain("12345678901");
    expect(savedClient.message).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(savedClient.message).toContain("[JWT_REDACTED]");
    expect(savedClient.stack).not.toContain("abc_client_token");
    expect(savedClient.userAgent).not.toContain("123.456.789-01");

    // Mais 14 requisições válidas completam o limite de 15/min para rateLimitIp
    for (let i = 0; i < 14; i++) {
      const okRes = await clientErrorPost(
        new NextRequest("http://localhost:3000/api/observability/client-error", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-real-ip": rateLimitIp,
          },
          body: JSON.stringify({
            message: `Client error burst ${i}`,
            pathname: "/transparencia",
          }),
        })
      );
      expect(okRes.status).toBe(201);
      const okBody = await okRes.json();
      createdErrorIds.push(okBody.id);
    }

    // 16ª requisição deve ser bloqueada com 429 + Retry-After
    const blockedRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": rateLimitIp,
        },
        body: JSON.stringify({
          message: "Should be rate limited",
          pathname: "/transparencia",
        }),
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(Number(blockedRes.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("5. GET /api/admin/observability e PATCH .../errors/[id] exigem autenticação (401) e retornam 403 para CHAMBER_ADMIN", async () => {
    const tempError = await prisma.systemErrorEvent.create({
      data: {
        source: "SERVER",
        chamberId,
        route: "/api/test-rbac",
        message: "Erro RBAC QA",
      },
      select: { id: true },
    });
    createdErrorIds.push(tempError.id);

    // Sem sessão -> 401
    setContext(OBS_CHAMBER_SLUG, null);
    const unauthGet = await adminObservabilityGet(
      new NextRequest("http://localhost:3000/api/admin/observability")
    );
    expect(unauthGet.status).toBe(401);

    const unauthPatch = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${tempError.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: true }),
        }
      ),
      { params: Promise.resolve({ id: tempError.id }) }
    );
    expect(unauthPatch.status).toBe(401);

    // CHAMBER_ADMIN -> 403
    setContext(OBS_CHAMBER_SLUG, chamberAdminToken);
    const forbiddenGet = await adminObservabilityGet(
      new NextRequest("http://localhost:3000/api/admin/observability")
    );
    expect(forbiddenGet.status).toBe(403);

    const forbiddenPatch = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${tempError.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: true }),
        }
      ),
      { params: Promise.resolve({ id: tempError.id }) }
    );
    expect(forbiddenPatch.status).toBe(403);
  });

  it("6. SUPER_ADMIN lê métricas, last-backup.json simulado e resolve/reabre erro gravando AuditLog", async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), "camara-obs-qa-"));
    const sampleUploadDir = path.join(tempUploadsDir, chamberId, "act-pdf");
    const systemDir = path.join(tempUploadsDir, ".system");
    await fs.mkdir(sampleUploadDir, { recursive: true });
    await fs.mkdir(systemDir, { recursive: true });

    await fs.writeFile(
      path.join(sampleUploadDir, "sample.pdf"),
      Buffer.from("%PDF-1.4\n%%EOF\n")
    );

    const simulatedBackup = {
      status: "OK" as const,
      finishedAt: new Date().toISOString(),
      dumpFile: "pg-20261228-030000.dump",
      uploadsFile: "uploads-20261228-030000.tar.gz",
      dumpSizeMb: 14.25,
      uploadsSizeMb: 3.5,
      sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      message: "Backup diário simulado para QA.",
    };
    await fs.writeFile(
      path.join(systemDir, "last-backup.json"),
      JSON.stringify(simulatedBackup),
      "utf8"
    );

    process.env.UPLOADS_DIR = tempUploadsDir;

    const targetError = await prisma.systemErrorEvent.create({
      data: {
        source: "CLIENT",
        chamberId,
        requestId: "req-resolve-qa-001",
        route: "/legislativo/proposicoes",
        message: "Erro simulado para resolução QA",
        resolved: false,
      },
      select: { id: true },
    });
    createdErrorIds.push(targetError.id);

    setContext(OBS_CHAMBER_SLUG, superAdminToken);

    const getRes = await adminObservabilityGet(
      new NextRequest(
        `http://localhost:3000/api/admin/observability?resolved=false&source=CLIENT&chamberId=${chamberId}&action=`
      )
    );
    expect(getRes.status).toBe(200);
    const body = await getRes.json();

    expect(body.runtime.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(body.runtime.nodeVersion).toMatch(/^v\d+/);
    expect(body.runtime.memoryRssMb).toBeGreaterThan(0);
    expect(body.runtime.memoryHeapUsedMb).toBeGreaterThan(0);

    expect(body.database.status).toBe("connected");
    expect(body.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(body.database.sizeMb).toBeGreaterThan(0);
    expect(body.database.activeConnections).toBeGreaterThanOrEqual(1);
    expect(body.database.chambersTotal).toBeGreaterThanOrEqual(1);
    expect(body.database.usersActive).toBeGreaterThanOrEqual(2);

    // .system/last-backup.json deve ser ignorado na contagem de arquivos de uploads
    expect(body.uploads.totalFiles).toBe(1);
    expect(body.lastBackup).toEqual(simulatedBackup);

    const foundTarget = body.errors.find(
      (item: { id: string }) => item.id === targetError.id
    );
    expect(foundTarget).toBeDefined();
    expect(foundTarget.resolved).toBe(false);

    // Resolve o incidente
    const patchResolveRes = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${targetError.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: true }),
        }
      ),
      { params: Promise.resolve({ id: targetError.id }) }
    );
    expect(patchResolveRes.status).toBe(200);
    const patchResolveBody = await patchResolveRes.json();
    expect(patchResolveBody.errorEvent.resolved).toBe(true);
    expect(patchResolveBody.errorEvent.resolvedByUserId).toBe(superAdminId);
    expect(patchResolveBody.errorEvent.resolvedAt).not.toBeNull();

    const auditRecord = await prisma.auditLog.findFirst({
      where: {
        entityType: "SystemErrorEvent",
        entityId: targetError.id,
        action: "SYSTEM_ERROR_RESOLVED",
      },
      orderBy: { createdAt: "desc" },
    });
    expect(auditRecord).not.toBeNull();
    if (auditRecord) createdAuditLogIds.push(auditRecord.id);

    // Verifica filtros resolved=true e action=SYSTEM_ERROR_RESOLVED
    const filteredRes = await adminObservabilityGet(
      new NextRequest(
        `http://localhost:3000/api/admin/observability?resolved=true&action=SYSTEM_ERROR_RESOLVED&chamberId=${chamberId}`
      )
    );
    expect(filteredRes.status).toBe(200);
    const filteredBody = await filteredRes.json();
    expect(
      filteredBody.errors.some((item: { id: string }) => item.id === targetError.id)
    ).toBe(true);
    expect(
      filteredBody.auditLogs.some(
        (log: { entityId: string; action: string }) =>
          log.entityId === targetError.id && log.action === "SYSTEM_ERROR_RESOLVED"
      )
    ).toBe(true);

    // Reabre o incidente
    const patchReopenRes = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${targetError.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: false }),
        }
      ),
      { params: Promise.resolve({ id: targetError.id }) }
    );
    expect(patchReopenRes.status).toBe(200);
    const reopenBody = await patchReopenRes.json();
    expect(reopenBody.errorEvent.resolved).toBe(false);
    expect(reopenBody.errorEvent.resolvedAt).toBeNull();

    const reopenAudit = await prisma.auditLog.findFirst({
      where: {
        entityType: "SystemErrorEvent",
        entityId: targetError.id,
        action: "SYSTEM_ERROR_REOPENED",
      },
    });
    expect(reopenAudit).not.toBeNull();
    if (reopenAudit) createdAuditLogIds.push(reopenAudit.id);

    // 404 para ID inexistente
    const notFoundRes = await adminObservabilityErrorPatch(
      new NextRequest(
        "http://localhost:3000/api/admin/observability/errors/inexistente-id",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: true }),
        }
      ),
      { params: Promise.resolve({ id: "inexistente-id" }) }
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("7. src/middleware.ts gera, valida e propaga x-request-id em respostas públicas e protegidas", async () => {
    const publicReqWithoutId = new NextRequest("http://localhost:3000/api/health");
    const publicResGenerated = await middleware(publicReqWithoutId);
    const generatedId = publicResGenerated.headers.get("x-request-id");
    expect(generatedId).toBeTruthy();
    expect(generatedId).toMatch(/^[a-zA-Z0-9._-]{8,128}$/);

    const customId = "req-qa-custom-trace-2026";
    const publicReqWithId = new NextRequest("http://localhost:3000/api/health", {
      headers: { "x-request-id": customId },
    });
    const publicResPropagated = await middleware(publicReqWithId);
    expect(publicResPropagated.headers.get("x-request-id")).toBe(customId);

    const invalidReqWithBadId = new NextRequest("http://localhost:3000/api/health", {
      headers: { "x-request-id": "invalid/id with spaces" },
    });
    const resReplaced = await middleware(invalidReqWithBadId);
    const replacedId = resReplaced.headers.get("x-request-id");
    expect(replacedId).toBeTruthy();
    expect(replacedId).not.toBe("invalid/id with spaces");

    const protectedUnauthReq = new NextRequest(
      "http://localhost:3000/api/admin/observability"
    );
    const protectedUnauthRes = await middleware(protectedUnauthReq);
    expect(protectedUnauthRes.status).toBe(401);
    expect(protectedUnauthRes.headers.get("x-request-id")).toBeTruthy();

    // Limites de comprimento (< 8 e > 128) devem ser substituídos por UUID
    const tooShortRes = await middleware(
      new NextRequest("http://localhost:3000/api/health", {
        headers: { "x-request-id": "abc1234" },
      })
    );
    expect(tooShortRes.headers.get("x-request-id")).not.toBe("abc1234");
    expect(tooShortRes.headers.get("x-request-id")).toMatch(
      /^[a-zA-Z0-9._-]{8,128}$/
    );

    const tooLongId = "a".repeat(129);
    const tooLongRes = await middleware(
      new NextRequest("http://localhost:3000/api/health", {
        headers: { "x-request-id": tooLongId },
      })
    );
    expect(tooLongRes.headers.get("x-request-id")).not.toBe(tooLongId);

    // Preserva x-request-id válido em redirect 307 e resposta 403
    const traceId = "req-trace-preserved-01";
    const pageRedirectRes = await middleware(
      new NextRequest("http://localhost:3000/dashboard/admin/observabilidade", {
        headers: { "x-request-id": traceId },
      })
    );
    expect(pageRedirectRes.status).toBe(307);
    expect(pageRedirectRes.headers.get("x-request-id")).toBe(traceId);

    const apiForbiddenRes = await middleware(
      new NextRequest(
        `http://localhost:3000/api/admin/observability?chamber=${OBS_CHAMBER_SLUG}`,
        {
          headers: {
            "x-request-id": traceId,
            cookie: `${SESSION_COOKIE_NAME}=${chamberAdminToken}`,
          },
        }
      )
    );
    expect(apiForbiddenRes.status).toBe(403);
    expect(apiForbiddenRes.headers.get("x-request-id")).toBe(traceId);
  });

  it("8. Boundary: logger lida com objetos cíclicos, inputs não-string e truncamento de stack > 8000 chars", async () => {
    const cyclic: Record<string, unknown> = {
      cpf: "123.456.789-01",
      password: "secret",
    };
    cyclic.self = cyclic;
    const arr: unknown[] = ["Bearer tok_cycle"];
    arr.push(arr);
    cyclic.arr = arr;

    const sanitized = sanitizeLogContext(cyclic);
    expect(sanitized?.cpf).toBe("[REDACTED]");
    expect(sanitized?.password).toBe("[REDACTED]");
    expect(sanitized?.self).toBe("[CIRCULAR]");
    expect(sanitized?.arr).toEqual(["Bearer [REDACTED]", "[CIRCULAR]"]);

    expect(sanitizeSensitiveText(null as unknown as string)).toBe("");
    expect(sanitizeSensitiveText(undefined as unknown as string)).toBe("");
    expect(sanitizeSensitiveText(12345 as unknown as string)).toBe("");
    expect(sanitizeLogContext(null as unknown as Record<string, unknown>)).toBeUndefined();

    const longErr = new Error("Stack overflow test CPF 123.456.789-01");
    longErr.stack = "Error: trace\n" + "  at fn (src/app.ts:1:1)\n".repeat(450);

    const errId = await captureServerError({
      requestId: "req-long-stack-01",
      chamberId,
      route: "/api/test/long-stack",
      statusCode: 500,
      error: longErr,
    });
    expect(typeof errId).toBe("string");
    if (errId) createdErrorIds.push(errId);

    const saved = await prisma.systemErrorEvent.findUniqueOrThrow({
      where: { id: errId! },
    });
    expect(saved.stack?.length).toBeLessThanOrEqual(8000);
    expect(saved.message).not.toContain("123.456.789-01");
  });

  it("9. Boundary: POST /api/observability/client-error rejeita JSON malformado, whitespace, payloads acima do limite e sanitiza x-request-id", async () => {
    const malRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.91",
        },
        body: "{json-invalido",
      })
    );
    expect(malRes.status).toBe(400);

    const wsRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.92",
        },
        body: JSON.stringify({ message: "   \t\n  ", pathname: "/transparencia" }),
      })
    );
    expect(wsRes.status).toBe(400);

    const oversizedRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.93",
        },
        body: JSON.stringify({ message: "x".repeat(2001), pathname: "/" }),
      })
    );
    expect(oversizedRes.status).toBe(400);

    const badReqIdRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.94",
          "x-request-id": 'bad"req id;' + "z".repeat(200),
        },
        body: JSON.stringify({
          message: "Erro com request-id inválido",
          pathname: "/transparencia",
        }),
      })
    );
    expect(badReqIdRes.status).toBe(201);
    const body = await badReqIdRes.json();
    createdErrorIds.push(body.id);

    const saved = await prisma.systemErrorEvent.findUniqueOrThrow({
      where: { id: body.id },
    });
    expect(saved.requestId).toMatch(/^[a-zA-Z0-9._-]{1,128}$/);
    expect(saved.requestId?.length).toBeLessThanOrEqual(128);
  });

  it("10. Boundary: GET /api/admin/observability bloqueia COUNCILOR (403) e resiste a UPLOADS_DIR ausente, last-backup.json corrompido/parcial e filtros vazios", async () => {
    setContext(OBS_CHAMBER_SLUG, councilorToken);
    const councilorRes = await adminObservabilityGet(
      new NextRequest("http://localhost:3000/api/admin/observability")
    );
    expect(councilorRes.status).toBe(403);

    const boundaryTempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "camara-obs-boundary-")
    );
    try {
      process.env.UPLOADS_DIR = path.join(boundaryTempDir, "missing-dir");
      setContext(OBS_CHAMBER_SLUG, superAdminToken);

      const missingDirRes = await adminObservabilityGet(
        new NextRequest(
          "http://localhost:3000/api/admin/observability?chamberId=&action=&resolved=&source="
        )
      );
      expect(missingDirRes.status).toBe(200);
      const missingBody = await missingDirRes.json();
      expect(missingBody.uploads).toEqual({ totalFiles: 0, totalSizeMb: 0 });
      expect(missingBody.lastBackup).toBeNull();

      const sysDir = path.join(boundaryTempDir, ".system");
      await fs.mkdir(sysDir, { recursive: true });
      await fs.writeFile(path.join(sysDir, "last-backup.json"), "{corrupt", "utf8");
      process.env.UPLOADS_DIR = boundaryTempDir;

      const corruptRes = await adminObservabilityGet(
        new NextRequest(
          "http://localhost:3000/api/admin/observability?resolved=invalid&source=UNKNOWN"
        )
      );
      expect(corruptRes.status).toBe(200);
      expect((await corruptRes.json()).lastBackup).toBeNull();

      await fs.writeFile(
        path.join(sysDir, "last-backup.json"),
        JSON.stringify({ status: "OK" }),
        "utf8"
      );
      const partialRes = await adminObservabilityGet(
        new NextRequest("http://localhost:3000/api/admin/observability")
      );
      expect(partialRes.status).toBe(200);
      expect((await partialRes.json()).lastBackup).toBeNull();
    } finally {
      await fs
        .rm(boundaryTempDir, { recursive: true, force: true })
        .catch(() => {});
    }
  });

  it("11. Boundary: PATCH /api/admin/observability/errors/[id] rejeita JSON inválido, campos ausentes/não-booleanos e resolve erro com chamberId=null", async () => {
    const nullChamberErr = await prisma.systemErrorEvent.create({
      data: {
        source: "SERVER",
        chamberId: null,
        route: "/api/health",
        message: "Erro sem câmara associada",
      },
      select: { id: true },
    });
    createdErrorIds.push(nullChamberErr.id);

    setContext(OBS_CHAMBER_SLUG, superAdminToken);

    const malRes = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${nullChamberErr.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: "{invalido",
        }
      ),
      { params: Promise.resolve({ id: nullChamberErr.id }) }
    );
    expect(malRes.status).toBe(400);

    const missingFieldRes = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${nullChamberErr.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      ),
      { params: Promise.resolve({ id: nullChamberErr.id }) }
    );
    expect(missingFieldRes.status).toBe(400);

    const nonBoolRes = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${nullChamberErr.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: "true" }),
        }
      ),
      { params: Promise.resolve({ id: nullChamberErr.id }) }
    );
    expect(nonBoolRes.status).toBe(400);

    const okRes = await adminObservabilityErrorPatch(
      new NextRequest(
        `http://localhost:3000/api/admin/observability/errors/${nullChamberErr.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: true }),
        }
      ),
      { params: Promise.resolve({ id: nullChamberErr.id }) }
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.errorEvent.resolved).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: {
        entityType: "SystemErrorEvent",
        entityId: nullChamberErr.id,
        action: "SYSTEM_ERROR_RESOLVED",
      },
    });
    expect(audit).not.toBeNull();
    if (audit) createdAuditLogIds.push(audit.id);
  });

  it("12. Regression: ReDoS resilience, camelCase token/pin vs opiniao, JSON-escaped secrets e fallback de requestId vazio", async () => {
    // 1. ReDoS resilience (< 50 ms)
    const start1 = performance.now();
    sanitizeSensitiveText('password: "' + "\\".repeat(200));
    const elapsed1 = performance.now() - start1;
    expect(elapsed1).toBeLessThan(50);

    const start2 = performance.now();
    sanitizeSensitiveText('\\"password\\":\\"' + "\\".repeat(200));
    const elapsed2 = performance.now() - start2;
    expect(elapsed2).toBeLessThan(50);

    const start3 = performance.now();
    const dottedNoDelim = sanitizeSensitiveText("a.".repeat(4000));
    expect(performance.now() - start3).toBeLessThan(50);
    expect(dottedNoDelim).toBe("a.".repeat(4000));

    const start4 = performance.now();
    const dottedWithSecret = sanitizeSensitiveText("a.".repeat(3990) + "password=secret");
    expect(performance.now() - start4).toBeLessThan(50);
    expect(dottedWithSecret).not.toContain("secret");
    expect(dottedWithSecret).toContain("password=[REDACTED]");

    const start5 = performance.now();
    const dbPassword = sanitizeSensitiveText("db.password=secret123");
    expect(performance.now() - start5).toBeLessThan(50);
    expect(dbPassword).toBe("db.password=[REDACTED]");

    // 2. sanitizeLogContext: redige camelCase tokens/pin e preserva opiniao/opinion
    const ctx = sanitizeLogContext({
      accessToken: "secret-access-token",
      refreshToken: "secret-refresh-token",
      sessionToken: "secret-session-token",
      userPin: "9876",
      opiniao: "Excelente transparencia",
      opinion: "Good portal",
    });
    expect(ctx?.accessToken).toBe("[REDACTED]");
    expect(ctx?.refreshToken).toBe("[REDACTED]");
    expect(ctx?.sessionToken).toBe("[REDACTED]");
    expect(ctx?.userPin).toBe("[REDACTED]");
    expect(ctx?.opiniao).toBe("Excelente transparencia");
    expect(ctx?.opinion).toBe("Good portal");

    // 3. JSON-escaped nested credentials
    const nestedJson = JSON.stringify({
      body: JSON.stringify({
        password: "NestedPassword@2026",
        pin: "4567",
        token: "nested_secret_tok_99",
      }),
    });
    const sanitizedNested = sanitizeSensitiveText(nestedJson);
    expect(sanitizedNested).not.toContain("NestedPassword@2026");
    expect(sanitizedNested).not.toContain("4567");
    expect(sanitizedNested).not.toContain("nested_secret_tok_99");

    // 4. POST /api/observability/client-error com requestId: "" faz fallback para header x-request-id
    const fallbackRes = await clientErrorPost(
      new NextRequest("http://localhost:3000/api/observability/client-error", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.95",
          "x-request-id": "req-empty-fallback-123",
        },
        body: JSON.stringify({
          message: "Erro com requestId string vazia",
          pathname: "/dashboard/admin/observabilidade",
          requestId: "",
        }),
      })
    );
    expect(fallbackRes.status).toBe(201);
    const fallbackBody = await fallbackRes.json();
    createdErrorIds.push(fallbackBody.id);

    const saved = await prisma.systemErrorEvent.findUniqueOrThrow({
      where: { id: fallbackBody.id },
    });
    expect(saved.requestId).toBe("req-empty-fallback-123");
  });
});

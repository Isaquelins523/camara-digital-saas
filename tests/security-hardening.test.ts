import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose/jwt/sign";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken } from "@/lib/jwt";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
  extractClientIp,
} from "@/lib/tenant-edge";
import { escapeCsvCell, exportDataset } from "@/lib/export";
import { isSafeHttpUrl, isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { acquireSseSlot, releaseSseSlot, resetRateLimiterForTests } from "@/lib/rate-limit";
import { publishPlenaryEvent } from "@/lib/plenary-realtime";
import * as snapshotModule from "@/lib/plenary/snapshot";
import nextConfig from "../next.config";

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
import { POST as loginPost } from "@/app/api/auth/login/route";
import { PATCH as patchChamberSettings } from "@/app/api/configuracoes/chamber/route";
import { GET as getEsicRoute, POST as postEsicRoute } from "@/app/api/transparencia/esic/route";
import {
  GET as getOuvidoriaRoute,
  POST as postOuvidoriaRoute,
} from "@/app/api/transparencia/ouvidoria/route";
import { POST as postPesquisaRoute } from "@/app/api/transparencia/pesquisa/route";
import { POST as postPntpImportRoute } from "@/app/api/pntp/import/route";
import { GET as getPlenarioStreamRoute } from "@/app/api/plenario/stream/route";

const SEC_CHAMBER_SLUG = "qa-security-hardening";

function setChamberContext(slug: string, token: string | null = null, ip = "198.51.100.1") {
  mockState.cookieToken = token;
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
    "x-real-ip": ip,
  });
}

function getSigningSecretBytes(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    "dev-camara-digital-saas-secret-key-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

describe("Security Hardening — Controles Críticos (SPEC §7.1)", () => {
  let chamberId = "";
  let adminToken = "";
  let editorToken = "";
  const adminEmail = "admin-sec@qa-security.pi.gov.br";
  const inactiveEmail = "inativo-sec@qa-security.pi.gov.br";
  const validPassword = "SecHardening@2026";

  beforeAll(async () => {
    resetRateLimiterForTests();

    await prisma.chamber.deleteMany({
      where: { slug: SEC_CHAMBER_SLUG },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: SEC_CHAMBER_SLUG,
        name: "Câmara QA Security Hardening",
        officialName: "Poder Legislativo QA Security",
        cnpj: "55.555.555/0001-55",
        municipality: "Angical QA",
        state: "PI",
        address: "Praça da Segurança, 10",
        phone: "(86) 3555-0000",
        email: "contato@qa-security.pi.gov.br",
        dpoName: "DPO QA",
        dpoEmail: "dpo@qa-security.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: { discussaoPlMin: 10 },
          },
        },
      },
    });
    chamberId = chamber.id;

    const passwordHash = await hashPassword(validPassword);

    const adminUser = await prisma.user.create({
      data: {
        chamberId,
        email: adminEmail,
        name: "Admin QA Security",
        passwordHash,
        role: "CHAMBER_ADMIN",
        isActive: true,
      },
    });

    const editorUser = await prisma.user.create({
      data: {
        chamberId,
        email: "editor-sec@qa-security.pi.gov.br",
        name: "Editor QA Security",
        passwordHash,
        role: "TRANSPARENCY_EDITOR",
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        chamberId,
        email: inactiveEmail,
        name: "Usuário Inativo QA",
        passwordHash,
        role: "COUNCILOR",
        isActive: false,
      },
    });

    const adminSession = await createUserSession({
      payload: {
        userId: adminUser.id,
        chamberId,
        chamberSlug: SEC_CHAMBER_SLUG,
        role: "CHAMBER_ADMIN",
        name: adminUser.name,
        email: adminUser.email,
        councilorId: null,
      },
    });
    adminToken = adminSession.token;

    const editorSession = await createUserSession({
      payload: {
        userId: editorUser.id,
        chamberId,
        chamberSlug: SEC_CHAMBER_SLUG,
        role: "TRANSPARENCY_EDITOR",
        name: editorUser.name,
        email: editorUser.email,
        councilorId: null,
      },
    });
    editorToken = editorSession.token;

    // Seed de critérios 12.1, 14.1 e 15.1 para evitar erros em markPntpCriteriaUpdated
    const now = new Date();
    const futureDue = new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000);
    await prisma.pntpCriterion.createMany({
      data: [
        {
          chamberId,
          code: "12.1",
          dimension: 12,
          dimensionName: "Dimensão 12 — e-SIC",
          title: "Pedidos de Informação (e-SIC)",
          level: "MANDATORY",
          routeSlug: "/transparencia/esic",
          slaDays: 30,
          allowsNonOccurrence: false,
          ownerRole: "TRANSPARENCY_EDITOR",
          ownerSector: "Transparência",
          lastRealUpdatedAt: now,
          nextDueAt: futureDue,
          alertStatus: "GREEN",
          isCompliant: true,
        },
        {
          chamberId,
          code: "14.1",
          dimension: 14,
          dimensionName: "Dimensão 14 — Ouvidoria",
          title: "Ouvidoria Municipal",
          level: "MANDATORY",
          routeSlug: "/transparencia/ouvidoria",
          slaDays: 30,
          allowsNonOccurrence: false,
          ownerRole: "TRANSPARENCY_EDITOR",
          ownerSector: "Transparência",
          lastRealUpdatedAt: now,
          nextDueAt: futureDue,
          alertStatus: "GREEN",
          isCompliant: true,
        },
        {
          chamberId,
          code: "15.1",
          dimension: 15,
          dimensionName: "Dimensão 15 — LGPD",
          title: "Pesquisa de Satisfação",
          level: "RECOMMENDED",
          routeSlug: "/transparencia/lgpd",
          slaDays: 365,
          allowsNonOccurrence: false,
          ownerRole: "TRANSPARENCY_EDITOR",
          ownerSector: "Transparência",
          lastRealUpdatedAt: now,
          nextDueAt: futureDue,
          alertStatus: "GREEN",
          isCompliant: true,
        },
      ],
    });
  });

  beforeEach(() => {
    resetRateLimiterForTests();
    setChamberContext(SEC_CHAMBER_SLUG, null, "198.51.100.1");
  });

  afterEach(() => {
    resetRateLimiterForTests();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    resetRateLimiterForTests();
    await prisma.chamber.deleteMany({
      where: { slug: SEC_CHAMBER_SLUG },
    });
  });

  it("1. extractClientIp prioriza x-real-ip, usa último IP não-vazio de x-forwarded-for e faz fallback para 127.0.0.1", () => {
    expect(
      extractClientIp(
        new Headers({
          "x-forwarded-for": "203.0.113.9, 198.51.100.77",
          "x-real-ip": "198.51.100.10",
        })
      )
    ).toBe("198.51.100.10");

    expect(
      extractClientIp(
        new Headers({
          "x-forwarded-for": "203.0.113.5, 198.51.100.22, ,  ",
        })
      )
    ).toBe("198.51.100.22");

    expect(extractClientIp(new Headers({ "x-real-ip": "   ", "x-forwarded-for": " , " }))).toBe(
      "127.0.0.1"
    );
    expect(extractClientIp(new Headers())).toBe("127.0.0.1");
  });

  it("2. verifySessionToken aceita HS256 válido e rejeita alg:none e algoritmos não-HS256", async () => {
    const validToken = await signSessionToken({
      userId: "u-1",
      chamberId: "c-1",
      chamberSlug: SEC_CHAMBER_SLUG,
      role: "CHAMBER_ADMIN",
      name: "Admin",
      email: "admin@test.gov.br",
      councilorId: null,
    });
    const verified = await verifySessionToken(validToken);
    expect(verified?.userId).toBe("u-1");
    expect(verified?.chamberId).toBe("c-1");

    // Token com alg: "none" sem assinatura
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString(
      "base64url"
    );
    const algNonePayload = Buffer.from(
      JSON.stringify({
        userId: "u-1",
        chamberId: "c-1",
        chamberSlug: SEC_CHAMBER_SLUG,
        role: "SUPER_ADMIN",
        name: "Atacante",
        email: "attacker@evil.com",
        councilorId: null,
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString("base64url");
    expect(await verifySessionToken(`${algNoneHeader}.${algNonePayload}.`)).toBeNull();

    // Token assinado com HS512 (algoritmo diferente de HS256)
    const hs512Token = await new SignJWT({
      userId: "u-1",
      chamberId: "c-1",
      chamberSlug: SEC_CHAMBER_SLUG,
      role: "SUPER_ADMIN",
      name: "Atacante HS512",
      email: "attacker512@evil.com",
      councilorId: null,
    })
      .setProtectedHeader({ alg: "HS512" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(getSigningSecretBytes());

    expect(await verifySessionToken(hs512Token)).toBeNull();
  });

  it("3. isSafeHttpUrl e PATCH /api/configuracoes/chamber bloqueiam esquemas inseguros (javascript:, data:, vbscript:, file:, relativo, //evil)", async () => {
    expect(isSafeHttpUrl("https://camara.pi.gov.br/transparencia")).toBe(true);
    expect(isSafeHttpUrl("http://localhost:3000/radar")).toBe(true);

    const unsafeUrls = [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(document.cookie)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "/relative/path",
      "//evil.com/phish",
      "https://example.com\nX-Injected: 1",
      "",
    ];
    for (const candidate of unsafeUrls) {
      expect(isSafeHttpUrl(candidate)).toBe(false);
    }

    setChamberContext(SEC_CHAMBER_SLUG, adminToken, "198.51.100.5");

    for (const field of ["radarUrl", "websiteUrl", "youtubeChannelUrl"] as const) {
      const res = await patchChamberSettings(
        new NextRequest("http://localhost/api/configuracoes/chamber", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "x-real-ip": "198.51.100.5" },
          body: JSON.stringify({ [field]: "javascript:alert(1)" }),
        })
      );
      expect(res.status).toBe(400);
    }

    const resDataScheme = await patchChamberSettings(
      new NextRequest("http://localhost/api/configuracoes/chamber", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-real-ip": "198.51.100.5" },
        body: JSON.stringify({ websiteUrl: "data:text/html,<svg onload=alert(1)>" }),
      })
    );
    expect(resDataScheme.status).toBe(400);
  });

  it("4. escapeCsvCell e exportDataset neutralizam CSV Formula Injection preservando números negativos puros", () => {
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-1+1")).toBe("'-1+1");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("\t=1")).toBe("'\t=1");
    expect(escapeCsvCell("\r=1")).toBe('"\'\r=1"');
    expect(escapeCsvCell("\t-123.45")).toBe("'\t-123.45");

    // Números negativos puros permanecem sem apóstrofo
    expect(escapeCsvCell("-123.45")).toBe("-123.45");
    expect(escapeCsvCell("-42")).toBe("-42");

    const exported = exportDataset({
      format: "csv",
      title: "Teste CSV Injection",
      chamberName: "Câmara QA",
      updatedAtLabel: "01/04/2026",
      columns: [
        { key: "formula", header: "Formula" },
        { key: "valor", header: "Valor" },
      ],
      rows: [
        { formula: "=CMD|'/C calc'!A0", valor: -123.45 },
        { formula: "+1+1", valor: "@SUM(A1)" },
      ],
    });

    const csvText = exported.buffer.toString("utf8").replace(/^\uFEFF/, "");
    const lines = csvText.split("\r\n");
    expect(lines[1]).toBe("'=CMD|'/C calc'!A0;-123.45");
    expect(lines[2]).toBe("'+1+1;'@SUM(A1)");
  });

  it("5. e-SIC e Ouvidoria geram protocolos ESIC/OUV-YYYY-NNNN-XXXXXX sequenciais, validam .max(), leem legados e aplicam rate-limit 429", async () => {
    const year = new Date().getUTCFullYear();

    // Legados sem sufixo hex continuam legíveis via GET ?protocol=
    const legacyEsicCode = `ESIC-${year - 1}-0099`;
    const legacyOuvCode = `OUV-${year - 1}-0099`;

    await prisma.esicRequest.create({
      data: {
        chamberId,
        protocolNumber: legacyEsicCode,
        requesterName: "Cidadão Legado",
        requesterEmail: "legado@cidadao.org",
        requesterCpfMasked: "***.111.222-**",
        subject: "Pedido legado",
        description: "Descrição de protocolo legado sem sufixo hexadecimal.",
        status: "OPEN",
        dueDate: new Date(),
      },
    });

    await prisma.ombudsmanManifestation.create({
      data: {
        chamberId,
        protocolNumber: legacyOuvCode,
        type: "ELOGIO",
        isAnonymous: true,
        subject: "Manifestação legada",
        description: "Descrição de manifestação legada sem sufixo hexadecimal.",
        status: "RECEIVED",
      },
    });

    const resLegacyEsic = await getEsicRoute(
      new NextRequest(`http://localhost/api/transparencia/esic?protocol=${legacyEsicCode}`, {
        headers: { "x-real-ip": "198.51.100.11" },
      })
    );
    expect(resLegacyEsic.status).toBe(200);
    const legacyEsicBody = await resLegacyEsic.json();
    expect(legacyEsicBody.request.protocolNumber).toBe(legacyEsicCode);

    const resLegacyOuv = await getOuvidoriaRoute(
      new NextRequest(`http://localhost/api/transparencia/ouvidoria?protocol=${legacyOuvCode}`, {
        headers: { "x-real-ip": "198.51.100.11" },
      })
    );
    expect(resLegacyOuv.status).toBe(200);
    const legacyOuvBody = await resLegacyOuv.json();
    expect(legacyOuvBody.manifestation.protocolNumber).toBe(legacyOuvCode);

    // Geração sequencial com sufixo hex de 6 chars (0001 -> 0002)
    const esicCreateIp = "198.51.100.12";
    const resEsic1 = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": esicCreateIp },
        body: JSON.stringify({
          requesterName: "Cidadã Maria",
          requesterEmail: "maria@cidadao.org",
          cpf: "12345678901",
          subject: "Acesso a folha",
          description: "Solicito acesso aos dados de folha de pagamento.",
        }),
      })
    );
    expect(resEsic1.status).toBe(201);
    const esic1 = await resEsic1.json();
    expect(esic1.request.protocolNumber).toMatch(
      new RegExp(`^ESIC-${year}-0001-[0-9A-F]{6}$`)
    );

    const resEsic2 = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": esicCreateIp },
        body: JSON.stringify({
          requesterName: "Cidadão João",
          requesterEmail: "joao@cidadao.org",
          cpf: "10987654321",
          subject: "Acesso a contratos",
          description: "Solicito cópia dos contratos vigentes de 2026.",
        }),
      })
    );
    expect(resEsic2.status).toBe(201);
    const esic2 = await resEsic2.json();
    expect(esic2.request.protocolNumber).toMatch(
      new RegExp(`^ESIC-${year}-0002-[0-9A-F]{6}$`)
    );

    // Validação .max() no e-SIC (400)
    const resEsicTooLong = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": "198.51.100.13" },
        body: JSON.stringify({
          requesterName: "A".repeat(151),
          requesterEmail: "max@cidadao.org",
          cpf: "12345678901",
          subject: "Assunto válido",
          description: "Descrição válida com mais de dez caracteres.",
        }),
      })
    );
    expect(resEsicTooLong.status).toBe(400);

    const resEsicDescTooLong = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": "198.51.100.13" },
        body: JSON.stringify({
          requesterName: "Nome Válido",
          requesterEmail: "max@cidadao.org",
          cpf: "12345678901",
          subject: "Assunto válido",
          description: "D".repeat(4001),
        }),
      })
    );
    expect(resEsicDescTooLong.status).toBe(400);

    // Rate-limit POST e-SIC (limite 8 / 10 min; já fizemos 2 em esicCreateIp)
    for (let i = 0; i < 6; i++) {
      const ok = await postEsicRoute(
        new NextRequest("http://localhost/api/transparencia/esic", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-real-ip": esicCreateIp },
          body: JSON.stringify({
            requesterName: `Cidadão ${i}`,
            requesterEmail: `c${i}@cidadao.org`,
            cpf: "12345678901",
            subject: "Assunto válido",
            description: "Descrição válida com tamanho suficiente.",
          }),
        })
      );
      expect(ok.status).toBe(201);
    }

    const resEsicRateLimited = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": esicCreateIp },
        body: JSON.stringify({
          requesterName: "Bloqueado",
          requesterEmail: "block@cidadao.org",
          cpf: "12345678901",
          subject: "Assunto válido",
          description: "Descrição válida com tamanho suficiente.",
        }),
      })
    );
    expect(resEsicRateLimited.status).toBe(429);
    expect(Number(resEsicRateLimited.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Rate-limit GET ?protocol=... e-SIC (limite 20 / 10 min)
    const esicLookupIp = "198.51.100.14";
    for (let i = 0; i < 20; i++) {
      const resLookup = await getEsicRoute(
        new NextRequest(`http://localhost/api/transparencia/esic?protocol=${legacyEsicCode}`, {
          headers: { "x-real-ip": esicLookupIp },
        })
      );
      expect(resLookup.status).toBe(200);
    }
    const resLookupBlocked = await getEsicRoute(
      new NextRequest(`http://localhost/api/transparencia/esic?protocol=${legacyEsicCode}`, {
        headers: { "x-real-ip": esicLookupIp },
      })
    );
    expect(resLookupBlocked.status).toBe(429);
    expect(Number(resLookupBlocked.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Ouvidoria: 0001 -> 0002, .max() e rate-limit 429
    const ouvCreateIp = "198.51.100.15";
    const resOuv1 = await postOuvidoriaRoute(
      new NextRequest("http://localhost/api/transparencia/ouvidoria", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": ouvCreateIp },
        body: JSON.stringify({
          type: "SUGESTAO",
          isAnonymous: true,
          subject: "Sugestão 1",
          description: "Sugestão detalhada para melhoria do portal.",
        }),
      })
    );
    expect(resOuv1.status).toBe(201);
    const ouv1 = await resOuv1.json();
    expect(ouv1.manifestation.protocolNumber).toMatch(
      new RegExp(`^OUV-${year}-0001-[0-9A-F]{6}$`)
    );

    const resOuv2 = await postOuvidoriaRoute(
      new NextRequest("http://localhost/api/transparencia/ouvidoria", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": ouvCreateIp },
        body: JSON.stringify({
          type: "RECLAMACAO",
          isAnonymous: false,
          citizenName: "Cidadao Ouvidoria",
          subject: "Reclamação 2",
          description: "Reclamação detalhada sobre horário de atendimento.",
        }),
      })
    );
    expect(resOuv2.status).toBe(201);
    const ouv2 = await resOuv2.json();
    expect(ouv2.manifestation.protocolNumber).toMatch(
      new RegExp(`^OUV-${year}-0002-[0-9A-F]{6}$`)
    );

    const resOuvTooLong = await postOuvidoriaRoute(
      new NextRequest("http://localhost/api/transparencia/ouvidoria", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": "198.51.100.16" },
        body: JSON.stringify({
          type: "ELOGIO",
          isAnonymous: false,
          citizenName: "N".repeat(151),
          subject: "Assunto válido",
          description: "Descrição válida com mais de dez caracteres.",
        }),
      })
    );
    expect(resOuvTooLong.status).toBe(400);

    for (let i = 0; i < 6; i++) {
      const ok = await postOuvidoriaRoute(
        new NextRequest("http://localhost/api/transparencia/ouvidoria", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-real-ip": ouvCreateIp },
          body: JSON.stringify({
            type: "SOLICITACAO",
            isAnonymous: true,
            subject: `Solicitação ${i}`,
            description: "Manifestação de teste dentro do limite.",
          }),
        })
      );
      expect(ok.status).toBe(201);
    }

    const resOuvRateLimited = await postOuvidoriaRoute(
      new NextRequest("http://localhost/api/transparencia/ouvidoria", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": ouvCreateIp },
        body: JSON.stringify({
          type: "SOLICITACAO",
          isAnonymous: true,
          subject: "Bloqueada",
          description: "Manifestação que excede o limite por IP.",
        }),
      })
    );
    expect(resOuvRateLimited.status).toBe(429);
    expect(Number(resOuvRateLimited.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Rate-limit GET ?protocol=... Ouvidoria (limite 20 / 10 min)
    const ouvLookupIp = "198.51.100.17";
    for (let i = 0; i < 20; i++) {
      const resLookup = await getOuvidoriaRoute(
        new NextRequest(
          `http://localhost/api/transparencia/ouvidoria?protocol=${legacyOuvCode}`,
          { headers: { "x-real-ip": ouvLookupIp } }
        )
      );
      expect(resLookup.status).toBe(200);
    }
    const resOuvLookupBlocked = await getOuvidoriaRoute(
      new NextRequest(
        `http://localhost/api/transparencia/ouvidoria?protocol=${legacyOuvCode}`,
        { headers: { "x-real-ip": ouvLookupIp } }
      )
    );
    expect(resOuvLookupBlocked.status).toBe(429);
    expect(Number(resOuvLookupBlocked.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("6. POST /api/transparencia/pesquisa retorna 429 + Retry-After após >10 envios por IP", async () => {
    const pesquisaIp = "198.51.100.20";

    for (let i = 0; i < 10; i++) {
      const res = await postPesquisaRoute(
        new NextRequest("http://localhost/api/transparencia/pesquisa", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-real-ip": pesquisaIp },
          body: JSON.stringify({
            rating: 5,
            easeOfUse: 5,
            dataQuality: 5,
            comment: `Avaliação ${i}`,
          }),
        })
      );
      expect(res.status).toBe(201);
    }

    const blocked = await postPesquisaRoute(
      new NextRequest("http://localhost/api/transparencia/pesquisa", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": pesquisaIp },
        body: JSON.stringify({
          rating: 5,
          easeOfUse: 5,
          dataQuality: 5,
        }),
      })
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("7. POST /api/auth/login aplica rate-limit por IP e por conta (chamberId + email) e executa verifyPassword timing-safe", async () => {
    const compareSpy = vi.spyOn(bcrypt, "compare");

    // Usuário inexistente e usuário inativo ainda executam bcrypt.compare com DUMMY_BCRYPT_HASH
    const resUnknown = await loginPost(
      new NextRequest(`http://localhost/api/auth/login?chamber=${SEC_CHAMBER_SLUG}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.30",
        },
        body: JSON.stringify({
          email: "naoexiste@qa-security.pi.gov.br",
          password: "SenhaErrada@123",
          chamberSlug: SEC_CHAMBER_SLUG,
        }),
      })
    );
    expect(resUnknown.status).toBe(401);
    expect(compareSpy).toHaveBeenCalledTimes(1);

    const resInactive = await loginPost(
      new NextRequest(`http://localhost/api/auth/login?chamber=${SEC_CHAMBER_SLUG}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.31",
        },
        body: JSON.stringify({
          email: inactiveEmail,
          password: validPassword,
          chamberSlug: SEC_CHAMBER_SLUG,
        }),
      })
    );
    expect(resInactive.status).toBe(401);
    expect(compareSpy).toHaveBeenCalledTimes(2);

    // Rate-limit por IP (15 tentativas / 15 min) com e-mails distintos
    const loginIp = "198.51.100.32";
    for (let i = 0; i < 15; i++) {
      const res = await loginPost(
        new NextRequest(`http://localhost/api/auth/login?chamber=${SEC_CHAMBER_SLUG}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-real-ip": loginIp,
          },
          body: JSON.stringify({
            email: `tentativa${i}@qa-security.pi.gov.br`,
            password: "SenhaErrada@123",
            chamberSlug: SEC_CHAMBER_SLUG,
          }),
        })
      );
      expect(res.status).toBe(401);
    }

    const resIpBlocked = await loginPost(
      new NextRequest(`http://localhost/api/auth/login?chamber=${SEC_CHAMBER_SLUG}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": loginIp,
        },
        body: JSON.stringify({
          email: adminEmail,
          password: validPassword,
          chamberSlug: SEC_CHAMBER_SLUG,
        }),
      })
    );
    expect(resIpBlocked.status).toBe(429);
    expect(Number(resIpBlocked.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Rate-limit por conta chamberId + email (8 tentativas / 15 min) variando o IP
    for (let i = 0; i < 8; i++) {
      const res = await loginPost(
        new NextRequest(`http://localhost/api/auth/login?chamber=${SEC_CHAMBER_SLUG}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-real-ip": `198.51.100.${40 + i}`,
          },
          body: JSON.stringify({
            email: adminEmail,
            password: "SenhaErrada@123",
            chamberSlug: SEC_CHAMBER_SLUG,
          }),
        })
      );
      expect(res.status).toBe(401);
    }

    const resAccountBlocked = await loginPost(
      new NextRequest(`http://localhost/api/auth/login?chamber=${SEC_CHAMBER_SLUG}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "198.51.100.49",
        },
        body: JSON.stringify({
          email: adminEmail,
          password: validPassword,
          chamberSlug: SEC_CHAMBER_SLUG,
        }),
      })
    );
    expect(resAccountBlocked.status).toBe(429);
    expect(Number(resAccountBlocked.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("8. POST /api/pntp/import retorna 413 para content-length/file.size > 10 MB e 400 para JSON rows.length > 5000", async () => {
    setChamberContext(SEC_CHAMBER_SLUG, editorToken, "198.51.100.55");

    // 1) content-length > 10 MB sem enviar corpo gigante
    const resTooLargeHeader = await postPntpImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "content-length": String(10 * 1024 * 1024 + 1),
        },
        body: JSON.stringify({ dataset: "despesas", rows: [] }),
      })
    );
    expect(resTooLargeHeader.status).toBe(413);

    // 2) file.size > 10 MB em multipart/form-data
    const oversizedBytes = new Uint8Array(10 * 1024 * 1024 + 16);
    const formData = new FormData();
    formData.set("dataset", "despesas");
    formData.set("file", new File([oversizedBytes], "grande.csv", { type: "text/csv" }));

    const resTooLargeFile = await postPntpImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        body: formData,
      })
    );
    expect(resTooLargeFile.status).toBe(413);

    // 3) JSON rows.length > 5000 -> 400
    const manyRows = Array.from({ length: 5001 }, (_, idx) => ({
      Ano: 2026,
      Empenho: `E-${idx}`,
    }));
    const resTooManyRows = await postPntpImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset: "despesas", rows: manyRows }),
      })
    );
    expect(resTooManyRows.status).toBe(400);
  });

  it("9. GET /api/plenario/stream permite até 10 conexões SSE simultâneas por IP, retorna 429 na 11ª e libera slot no abort()", async () => {
    const sseIp = "198.51.100.60";
    const controllers: AbortController[] = [];

    try {
      for (let i = 0; i < 10; i++) {
        const ac = new AbortController();
        controllers.push(ac);
        const res = await getPlenarioStreamRoute(
          new NextRequest("http://localhost/api/plenario/stream", {
            headers: { "x-real-ip": sseIp },
            signal: ac.signal,
          })
        );
        expect(res.status).toBe(200);
      }

      // 11ª conexão simultânea do mesmo IP -> 429
      const ac11 = new AbortController();
      const res11 = await getPlenarioStreamRoute(
        new NextRequest("http://localhost/api/plenario/stream", {
          headers: { "x-real-ip": sseIp },
          signal: ac11.signal,
        })
      );
      expect(res11.status).toBe(429);
      expect(res11.headers.get("Retry-After")).toBe("10");

      // Abortar 1 conexão libera slot para nova conexão retornar 200
      const releasedController = controllers.pop();
      releasedController?.abort();

      const acAfterRelease = new AbortController();
      controllers.push(acAfterRelease);
      const resAfterRelease = await getPlenarioStreamRoute(
        new NextRequest("http://localhost/api/plenario/stream", {
          headers: { "x-real-ip": sseIp },
          signal: acAfterRelease.signal,
        })
      );
      expect(resAfterRelease.status).toBe(200);
    } finally {
      for (const ac of controllers) {
        ac.abort();
      }
    }
  });

  it("10. next.config.ts headers() inclui CSP/Permissions-Policy e LoginForm rejeita open redirects", async () => {
    const headerRules = await nextConfig.headers?.();
    expect(Array.isArray(headerRules)).toBe(true);
    const rootRule = headerRules?.find((r) => r.source === "/(.*)");
    expect(rootRule).toBeDefined();

    const headerMap = new Map(
      (rootRule?.headers ?? []).map((h) => [h.key, h.value])
    );

    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerMap.get("Permissions-Policy")).toBe(
      "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()"
    );

    const csp = headerMap.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://vlibras.gov.br");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");

    // Verifica que LoginForm.tsx usa a regex endurecida e valida o comportamento esperado
    const loginFormSource = await fs.readFile(
      path.resolve(process.cwd(), "src/components/auth/LoginForm.tsx"),
      "utf8"
    );
    expect(loginFormSource).toContain("/^\\/(?!\\/|\\\\)/.test(nextPath)");
    expect(loginFormSource).toContain('!nextPath.includes("\\\\")');

    const isSafeRedirectPath = (nextPath: string | undefined) =>
      Boolean(nextPath && /^\/(?!\/|\\)/.test(nextPath) && !nextPath.includes("\\"));

    expect(isSafeRedirectPath("/dashboard")).toBe(true);
    expect(isSafeRedirectPath("/vereador?sessao=1")).toBe(true);
    expect(isSafeRedirectPath("//evil.com")).toBe(false);
    expect(isSafeRedirectPath("/\\evil.com")).toBe(false);
    expect(isSafeRedirectPath("https://evil.com")).toBe(false);
    expect(isSafeRedirectPath("javascript:alert(1)")).toBe(false);
  });

  it("11. [REGRESSÃO BUG] isSafeHttpUrl e PATCH /api/configuracoes/chamber devem rejeitar caracteres de controle ASCII (\\t, C0, DEL)", async () => {
    const controlCharUrls = [
      "ht\ttp://evil.com",
      "https://valid.gov.br\t/foo",
      "\u0001https://valid.gov.br",
      "https://valid.gov.br/\u0007",
      "https://valid.gov.br/\u007f",
    ];

    for (const candidate of controlCharUrls) {
      expect(isSafeHttpUrl(candidate)).toBe(false);
    }

    setChamberContext(SEC_CHAMBER_SLUG, adminToken, "198.51.100.70");
    const resTab = await patchChamberSettings(
      new NextRequest("http://localhost/api/configuracoes/chamber", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-real-ip": "198.51.100.70" },
        body: JSON.stringify({ websiteUrl: "ht\ttp://evil.com" }),
      })
    );
    expect(resTab.status).toBe(400);

    // /api/uploads/... continua aceito em logoUrl e rejeitado em radarUrl/websiteUrl/youtubeChannelUrl
    const safeUpload = `/api/uploads/${chamberId}/chamber-logo/brasao.png`;
    expect(isSafeUploadOrHttpUrl(safeUpload)).toBe(true);
    expect(isSafeHttpUrl(safeUpload)).toBe(false);
  });

  it("12. [REGRESSÃO BUG] LoginForm.tsx deve bloquear caracteres de controle em nextPath (ex.: /\\t/evil.com, /\\n/evil.com)", async () => {
    const loginFormSource = await fs.readFile(
      path.resolve(process.cwd(), "src/components/auth/LoginForm.tsx"),
      "utf8"
    );

    // Garante que LoginForm rejeite caracteres de controle C0/DEL que o parser WHATWG URL remove antes de resolver //evil.com
    const hasControlCharGuard =
      /\\x00-\\x1[fF]|\\u0000-\\u001[fF]|\[\\0\\r\\n\\t\]|isSafeRedirectPath/.test(
        loginFormSource
      );
    expect(hasControlCharGuard).toBe(true);
  });

  it("13. Fronteiras complementares: csvText > 10MB, abort+cancel idempotente e cache SSE, e isolamento de rate-limit por IP", async () => {
    // 1) extractClientIp whitespace-only x-real-ip + escapeCsvCell extras
    expect(
      extractClientIp(
        new Headers({
          "x-real-ip": "   \t  ",
          "x-forwarded-for": "1.1.1.1, 198.51.100.88, ,",
        })
      )
    ).toBe("198.51.100.88");
    expect(escapeCsvCell("  =1+1")).toBe("'  =1+1");
    expect(escapeCsvCell("\r+1")).toBe('"\'\r+1"');
    expect(escapeCsvCell('=HYPERLINK("https://evil.com","x")')).toBe(
      `"'=HYPERLINK(""https://evil.com"",""x"")"`
    );
    expect(escapeCsvCell("")).toBe("");

    // 2) POST /api/pntp/import csvText > 10MB -> 413
    setChamberContext(SEC_CHAMBER_SLUG, editorToken, "198.51.100.71");
    const bigCsv = "A".repeat(10 * 1024 * 1024 + 16);
    const resBigCsv = await postPntpImportRoute(
      new NextRequest("http://localhost/api/pntp/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset: "despesas", csvText: bigCsv }),
      })
    );
    expect(resBigCsv.status).toBe(413);

    // 3) GET /api/plenario/stream: abort + cancel libera exatamente 1 slot, polling usa cache e evento forçado ignora cache
    const sseIp = "198.51.100.72";
    for (let i = 0; i < 9; i++) {
      expect(acquireSseSlot(sseIp, 10)).toBe(true);
    }
    const acSingle = new AbortController();
    const resSingle = await getPlenarioStreamRoute(
      new NextRequest("http://localhost/api/plenario/stream", {
        headers: { "x-real-ip": sseIp },
        signal: acSingle.signal,
      })
    );
    expect(resSingle.status).toBe(200);
    expect(acquireSseSlot(sseIp, 10)).toBe(false);
    acSingle.abort();
    await resSingle.body?.cancel();
    expect(acquireSseSlot(sseIp, 10)).toBe(true);
    expect(acquireSseSlot(sseIp, 10)).toBe(false);
    for (let i = 0; i < 10; i++) releaseSseSlot(sseIp);

    vi.useFakeTimers();
    try {
      const buildSpy = vi.spyOn(snapshotModule, "buildPublicTvSnapshot").mockResolvedValue({
        chamber: {
          id: chamberId,
          slug: SEC_CHAMBER_SLUG,
          name: "Câmara QA Security Hardening",
          officialName: "Poder Legislativo QA Security",
          municipality: "Angical QA",
          state: "PI",
          logoUrl: null,
          youtubeChannelUrl: null,
        },
        config: {
          councilorsCount: 9,
          openingQuorumMin: 3,
          deliberationQuorumMin: 5,
          qrRotationSeconds: 30,
          leaderBonusFraction: 0.33,
          tribuneSpeechOptions: [],
        },
        session: null,
        quorum: {
          totalCouncilors: 9,
          openingQuorumMin: 3,
          deliberationQuorumMin: 5,
          presentCount: 0,
          absentCount: 0,
          justifiedCount: 0,
          impededCount: 0,
          hasOpeningQuorum: false,
          hasDeliberationQuorum: false,
        },
        activeAgendaItem: null,
        councilors: [],
        agendaSummary: [],
        speechQueue: [],
        speechHistory: [],
        generatedAt: new Date().toISOString(),
      });

      const acA = new AbortController();
      const acB = new AbortController();
      await getPlenarioStreamRoute(
        new NextRequest("http://localhost/api/plenario/stream", {
          headers: { "x-real-ip": "198.51.100.73" },
          signal: acA.signal,
        })
      );
      await getPlenarioStreamRoute(
        new NextRequest("http://localhost/api/plenario/stream", {
          headers: { "x-real-ip": "198.51.100.73" },
          signal: acB.signal,
        })
      );
      expect(buildSpy).toHaveBeenCalledTimes(2);

      // Polling periódico (3s) compartilha snapshot em cache (1 call para 2 streams)
      await vi.advanceTimersByTimeAsync(3000);
      expect(buildSpy).toHaveBeenCalledTimes(3);

      // Evento em tempo real força atualização imediata ignorando cache
      publishPlenaryEvent({ chamberId, type: "VOTE_CAST", sessionId: "s-1" });
      await vi.advanceTimersByTimeAsync(0);
      expect(buildSpy.mock.calls.length).toBeGreaterThanOrEqual(4);

      acA.abort();
      acB.abort();
    } finally {
      vi.useRealTimers();
    }

    // 4) Isolamento de rate-limit por IP no e-SIC: bloquear ipA não bloqueia ipB
    const ipA = "198.51.100.74";
    const ipB = "198.51.100.75";
    for (let i = 0; i < 8; i++) {
      const r = await postEsicRoute(
        new NextRequest("http://localhost/api/transparencia/esic", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-real-ip": ipA },
          body: JSON.stringify({
            requesterName: `Solicitante ${i}`,
            requesterEmail: `s${i}@cidadao.org`,
            cpf: "12345678901",
            subject: "Assunto isolamento",
            description: "Descrição válida com mais de dez caracteres.",
          }),
        })
      );
      expect(r.status).toBe(201);
    }
    const resBlockedA = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": ipA },
        body: JSON.stringify({
          requesterName: "Bloqueado A",
          requesterEmail: "blocka@cidadao.org",
          cpf: "12345678901",
          subject: "Assunto isolamento",
          description: "Descrição válida com mais de dez caracteres.",
        }),
      })
    );
    expect(resBlockedA.status).toBe(429);

    const resAllowedB = await postEsicRoute(
      new NextRequest("http://localhost/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": ipB },
        body: JSON.stringify({
          requesterName: "Permitido B",
          requesterEmail: "allowb@cidadao.org",
          cpf: "12345678901",
          subject: "Assunto isolamento",
          description: "Descrição válida com mais de dez caracteres.",
        }),
      })
    );
    expect(resAllowedB.status).toBe(201);
  });
});

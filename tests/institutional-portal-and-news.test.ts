import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import { canAccessPath, isSafeUploadOrHttpUrl } from "@/lib/rbac";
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
import { PATCH as patchChamberSettings } from "@/app/api/configuracoes/chamber/route";
import { GET as getNewsRoute, POST as postNewsRoute } from "@/app/api/noticias/route";
import {
  DELETE as deleteNewsRoute,
  PATCH as patchNewsRoute,
} from "@/app/api/noticias/[id]/route";

const SLUG_A = "qa-institucional-a";
const SLUG_B = "qa-institucional-b";

function setTenantContext(slug: string, token: string | null) {
  mockState.cookieToken = token;
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
    "x-real-ip": "198.51.100.42",
  });
}

describe("Portal Institucional, Notícias Multi-Câmara e Validação de URLs", () => {
  let chamberAId = "";
  let chamberBId = "";
  let adminAToken = "";
  let editorAToken = "";
  let councilorAToken = "";
  let adminBToken = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [SLUG_A, SLUG_B] } },
    });

    const passwordHash = await hashPassword("Institucional@2026");

    const chamberA = await prisma.chamber.create({
      data: {
        slug: SLUG_A,
        name: "Câmara QA Institucional A",
        officialName: "Poder Legislativo QA A",
        cnpj: "61.111.111/0001-61",
        municipality: "Município QA A",
        state: "PI",
        address: "Praça A, 100",
        phone: "(86) 3611-0001",
        email: "contato@qa-a.pi.gov.br",
        dpoName: "DPO A",
        dpoEmail: "dpo@qa-a.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: { discussaoPlMin: 10 },
          },
        },
      },
    });
    chamberAId = chamberA.id;

    const chamberB = await prisma.chamber.create({
      data: {
        slug: SLUG_B,
        name: "Câmara QA Institucional B",
        officialName: "Poder Legislativo QA B",
        cnpj: "62.222.222/0001-62",
        municipality: "Município QA B",
        state: "PI",
        address: "Praça B, 200",
        phone: "(86) 3622-0002",
        email: "contato@qa-b.pi.gov.br",
        dpoName: "DPO B",
        dpoEmail: "dpo@qa-b.pi.gov.br",
        isActive: true,
        regimentConfig: {
          create: {
            legislativePeriodsJson: [{ start: "02-01", end: "12-20" }],
            tribuneTimesJson: { discussaoPlMin: 10 },
          },
        },
      },
    });
    chamberBId = chamberB.id;

    const [adminA, editorA, councilorA, adminB] = await Promise.all([
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Admin Câmara A",
          email: "admin@qa-a.pi.gov.br",
          passwordHash,
          role: "CHAMBER_ADMIN",
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Editor Transparência A",
          email: "editor@qa-a.pi.gov.br",
          passwordHash,
          role: "TRANSPARENCY_EDITOR",
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Vereador A",
          email: "vereador@qa-a.pi.gov.br",
          passwordHash,
          role: "COUNCILOR",
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberBId,
          name: "Admin Câmara B",
          email: "admin@qa-b.pi.gov.br",
          passwordHash,
          role: "CHAMBER_ADMIN",
        },
      }),
    ]);

    const [sAdminA, sEditorA, sCouncilorA, sAdminB] = await Promise.all([
      createUserSession({
        payload: {
          userId: adminA.id,
          chamberId: chamberAId,
          chamberSlug: SLUG_A,
          email: adminA.email,
          name: adminA.name,
          role: adminA.role,
          councilorId: null,
        },
      }),
      createUserSession({
        payload: {
          userId: editorA.id,
          chamberId: chamberAId,
          chamberSlug: SLUG_A,
          email: editorA.email,
          name: editorA.name,
          role: editorA.role,
          councilorId: null,
        },
      }),
      createUserSession({
        payload: {
          userId: councilorA.id,
          chamberId: chamberAId,
          chamberSlug: SLUG_A,
          email: councilorA.email,
          name: councilorA.name,
          role: councilorA.role,
          councilorId: null,
        },
      }),
      createUserSession({
        payload: {
          userId: adminB.id,
          chamberId: chamberBId,
          chamberSlug: SLUG_B,
          email: adminB.email,
          name: adminB.name,
          role: adminB.role,
          councilorId: null,
        },
      }),
    ]);

    adminAToken = sAdminA.token;
    editorAToken = sEditorA.token;
    councilorAToken = sCouncilorA.token;
    adminBToken = sAdminB.token;
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [SLUG_A, SLUG_B] } },
    });
  });

  it("1. Isolamento multi-câmara em ChamberNews: Câmara B não vê, não edita e não exclui notícia da Câmara A", async () => {
    // Câmara A cria notícia como TRANSPARENCY_EDITOR
    setTenantContext(SLUG_A, editorAToken);
    const createReq = new NextRequest("http://localhost/api/noticias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Sessão Extraordinária de Aprovação do Orçamento QA",
        summary: "Resumo oficial da sessão extraordinária na Câmara QA A.",
        content:
          "A Câmara QA A realizou sessão extraordinária com votação nominal e publicação imediata na transparência.",
        category: "Sessão",
        isFeatured: true,
        published: true,
      }),
    });

    const createRes = await postNewsRoute(createReq);
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      news: { id: string; slug: string; chamberId: string };
    };
    expect(createdJson.news.chamberId).toBe(chamberAId);
    const newsIdA = createdJson.news.id;

    // Câmara B lista notícias → NÃO deve ver a notícia da Câmara A
    setTenantContext(SLUG_B, adminBToken);
    const listBRes = await getNewsRoute(new NextRequest("http://localhost/api/noticias"));
    expect(listBRes.status).toBe(200);
    const listBJson = (await listBRes.json()) as { news: Array<{ id: string }> };
    expect(listBJson.news.some((n) => n.id === newsIdA)).toBe(false);

    // Câmara B tenta editar notícia da Câmara A → 404
    const patchBRes = await patchNewsRoute(
      new NextRequest(`http://localhost/api/noticias/${newsIdA}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Tentativa Cross-Tenant Invasiva" }),
      }),
      { params: Promise.resolve({ id: newsIdA }) }
    );
    expect(patchBRes.status).toBe(404);

    // Câmara B tenta excluir notícia da Câmara A → 404
    const deleteBRes = await deleteNewsRoute(
      new NextRequest(`http://localhost/api/noticias/${newsIdA}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: newsIdA }) }
    );
    expect(deleteBRes.status).toBe(404);

    // Câmara A consegue editar e excluir normalmente, com AuditLog gravado
    setTenantContext(SLUG_A, adminAToken);
    const patchARes = await patchNewsRoute(
      new NextRequest(`http://localhost/api/noticias/${newsIdA}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Sessão Extraordinária Atualizada QA", published: false }),
      }),
      { params: Promise.resolve({ id: newsIdA }) }
    );
    expect(patchARes.status).toBe(200);

    const deleteARes = await deleteNewsRoute(
      new NextRequest(`http://localhost/api/noticias/${newsIdA}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: newsIdA }) }
    );
    expect(deleteARes.status).toBe(200);

    const auditCount = await prisma.auditLog.count({
      where: {
        chamberId: chamberAId,
        entityType: "ChamberNews",
        entityId: newsIdA,
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(3);
  });

  it("2. RBAC em /dashboard/noticias e /api/noticias bloqueia perfis não autorizados e anônimos", async () => {
    expect(canAccessPath("SUPER_ADMIN", "/dashboard/noticias")).toBe(true);
    expect(canAccessPath("CHAMBER_ADMIN", "/dashboard/noticias")).toBe(true);
    expect(canAccessPath("LEGISLATIVE_SECRETARY", "/dashboard/noticias")).toBe(true);
    expect(canAccessPath("TRANSPARENCY_EDITOR", "/dashboard/noticias")).toBe(true);
    expect(canAccessPath("COUNCILOR", "/dashboard/noticias")).toBe(false);
    expect(canAccessPath("ASSET_FLEET_MANAGER", "/dashboard/noticias")).toBe(false);

    // Sem autenticação → 401
    setTenantContext(SLUG_A, null);
    const anonRes = await getNewsRoute(new NextRequest("http://localhost/api/noticias"));
    expect(anonRes.status).toBe(401);

    // Vereador (COUNCILOR) → 403
    setTenantContext(SLUG_A, councilorAToken);
    const councilorGetRes = await getNewsRoute(new NextRequest("http://localhost/api/noticias"));
    expect(councilorGetRes.status).toBe(403);

    const councilorPostRes = await postNewsRoute(
      new NextRequest("http://localhost/api/noticias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Tentativa sem permissão",
          summary: "Resumo de teste sem permissão suficiente.",
          content: "Conteúdo suficientemente longo para passar no Zod mas barrar no RBAC.",
        }),
      })
    );
    expect(councilorPostRes.status).toBe(403);
  });

  it("3. Validação Zod de URLs em configurações institucionais e capa de notícia rejeita javascript:/data: e aceita http(s)/uploads", async () => {
    expect(
      isSafeUploadOrHttpUrl(`/api/uploads/${chamberAId}/organic-law-pdf/1700000000-abcdef.pdf`)
    ).toBe(true);
    expect(
      isSafeUploadOrHttpUrl(`/api/uploads/${chamberAId}/news-cover/1700000000-abcdef.png`)
    ).toBe(true);
    expect(isSafeUploadOrHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUploadOrHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(false);

    setTenantContext(SLUG_A, adminAToken);

    // Rejeita javascript: em instagramUrl, officialGazetteUrl e organicLawUrl
    for (const badPayload of [
      { instagramUrl: "javascript:alert(1)" },
      { officialGazetteUrl: "javascript:void(0)" },
      { organicLawUrl: "javascript:alert(document.cookie)" },
      { internalRegimentUrl: "data:application/pdf;base64,JVBERi0=" },
    ]) {
      const res = await patchChamberSettings(
        new NextRequest("http://localhost/api/configuracoes/chamber", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(badPayload),
        })
      );
      expect(res.status).toBe(400);
    }

    // Rejeita javascript: na capa de notícia
    const badCoverRes = await postNewsRoute(
      new NextRequest("http://localhost/api/noticias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Notícia com URL maliciosa",
          summary: "Resumo válido para testar validação de coverImageUrl.",
          content: "Texto completo válido para testar rejeição de URL perigosa na capa.",
          coverImageUrl: "javascript:alert(1)",
        }),
      })
    );
    expect(badCoverRes.status).toBe(400);

    // Aceita valores válidos e persiste na Câmara A
    const okRes = await patchChamberSettings(
      new NextRequest("http://localhost/api/configuracoes/chamber", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          officeHours: "Segunda a sexta-feira, das 08h às 13h30",
          instagramUrl: "https://instagram.com/camaraqa",
          officialGazetteUrl: "https://www.diarioficialdosmunicipios.org/",
          esicEmail: "esic@qa-a.pi.gov.br",
          ouvidoriaEmail: "ouvidoria@qa-a.pi.gov.br",
          organicLawUrl: `/api/uploads/${chamberAId}/organic-law-pdf/1700000000-abcdef.pdf`,
          internalRegimentUrl: "https://camaraqa.pi.gov.br/regimento.pdf",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      chamber: {
        officeHours: string | null;
        instagramUrl: string | null;
        officialGazetteUrl: string | null;
        esicEmail: string | null;
        ouvidoriaEmail: string | null;
        organicLawUrl: string | null;
        internalRegimentUrl: string | null;
      };
    };
    expect(okJson.chamber.officeHours).toBe("Segunda a sexta-feira, das 08h às 13h30");
    expect(okJson.chamber.esicEmail).toBe("esic@qa-a.pi.gov.br");
    expect(okJson.chamber.ouvidoriaEmail).toBe("ouvidoria@qa-a.pi.gov.br");
    expect(okJson.chamber.organicLawUrl).toContain("/organic-law-pdf/");
  });

  it("4. Seed idempotente populou dados institucionais e 3 notícias oficiais de Angical do Piauí-PI", async () => {
    const angical = await prisma.chamber.findUnique({
      where: { slug: "angical-pi" },
      select: {
        id: true,
        officeHours: true,
        esicEmail: true,
        ouvidoriaEmail: true,
        officialGazetteUrl: true,
        instagramUrl: true,
      },
    });
    expect(angical).not.toBeNull();
    expect(angical?.officeHours).toBeTruthy();
    expect(angical?.esicEmail).toBeTruthy();
    expect(angical?.ouvidoriaEmail).toBeTruthy();
    expect(angical?.officialGazetteUrl).toBeTruthy();

    const angicalNews = await prisma.chamberNews.findMany({
      where: { chamberId: angical!.id, published: true },
    });
    expect(angicalNews.length).toBeGreaterThanOrEqual(3);
    expect(angicalNews.some((n) => n.isFeatured)).toBe(true);
  });
});

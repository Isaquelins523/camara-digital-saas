import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import { CHAMBER_HOST_HEADER, CHAMBER_SLUG_HEADER, CHAMBER_SOURCE_HEADER } from "@/lib/tenant-edge";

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

class RedirectInterrupt extends Error {
  readonly location: string;
  constructor(location: string) {
    super(`NEXT_REDIRECT:${location}`);
    this.location = location;
  }
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectInterrupt(url);
  },
}));

import { createUserSession, hashPassword, requireAuth } from "@/lib/auth";
import { GET as getAuthMe } from "@/app/api/auth/me/route";

const ISOLATION_CHAMBER_SLUG = "isolamento-me-test";

describe("Isolamento de /api/auth/me e requireAuth quando currentChamber é null", () => {
  let testChamberId = "";
  let presidentToken = "";
  let superAdminToken = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: ISOLATION_CHAMBER_SLUG },
    });

    const chamber = await prisma.chamber.create({
      data: {
        slug: ISOLATION_CHAMBER_SLUG,
        name: "Câmara Teste Isolamento Auth",
        officialName: "Poder Legislativo Teste Isolamento",
        cnpj: "55.555.555/0001-55",
        municipality: "Município Teste",
        state: "PI",
        address: "Centro",
        phone: "(86) 3000-0000",
        email: "contato@isolamento-test.pi.gov.br",
        dpoName: "DPO Teste",
        dpoEmail: "dpo@isolamento-test.pi.gov.br",
        isActive: true,
      },
    });
    testChamberId = chamber.id;

    const passwordHash = await hashPassword("SenhaTeste@2026");

    const president = await prisma.user.create({
      data: {
        chamberId: testChamberId,
        email: "presidente@isolamento-test.pi.gov.br",
        name: "Presidente Isolamento",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });

    const superAdmin = await prisma.user.create({
      data: {
        chamberId: testChamberId,
        email: "superadmin@isolamento-test.pi.gov.br",
        name: "Super Admin Isolamento",
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });

    const presSession = await createUserSession({
      payload: {
        userId: president.id,
        chamberId: testChamberId,
        chamberSlug: ISOLATION_CHAMBER_SLUG,
        chamberCustomDomain: null,
        role: "PRESIDENT",
        name: president.name,
        email: president.email,
        councilorId: null,
      },
    });
    presidentToken = presSession.token;

    const superSession = await createUserSession({
      payload: {
        userId: superAdmin.id,
        chamberId: testChamberId,
        chamberSlug: ISOLATION_CHAMBER_SLUG,
        chamberCustomDomain: null,
        role: "SUPER_ADMIN",
        name: superAdmin.name,
        email: superAdmin.email,
        councilorId: null,
      },
    });
    superAdminToken = superSession.token;
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { id: testChamberId },
    });
    await prisma.$disconnect();
  });

  it("GET /api/auth/me retorna 403 para não-SUPER_ADMIN quando ?chamber=camara-fantasma (currentChamber === null)", async () => {
    mockState.cookieToken = presidentToken;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "localhost",
      [CHAMBER_SLUG_HEADER]: "camara-fantasma",
      [CHAMBER_SOURCE_HEADER]: "query",
    });

    const res = await getAuthMe();
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.authenticated).toBe(false);
    expect(body.user).toBeNull();
  });

  it("GET /api/auth/me retorna 403 para não-SUPER_ADMIN em domínio externo desconhecido (unknownchamber.org)", async () => {
    mockState.cookieToken = presidentToken;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "unknownchamber.org",
      [CHAMBER_SOURCE_HEADER]: "custom_domain",
    });

    const res = await getAuthMe();
    expect(res.status).toBe(403);
  });

  it("GET /api/auth/me permite SUPER_ADMIN mesmo quando currentChamber é null e permite PRESIDENT na própria Câmara", async () => {
    mockState.cookieToken = superAdminToken;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "localhost",
      [CHAMBER_SLUG_HEADER]: "camara-fantasma",
      [CHAMBER_SOURCE_HEADER]: "query",
    });

    const resSuper = await getAuthMe();
    expect(resSuper.status).toBe(200);
    const bodySuper = await resSuper.json();
    expect(bodySuper.authenticated).toBe(true);
    expect(bodySuper.user.role).toBe("SUPER_ADMIN");

    mockState.cookieToken = presidentToken;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "localhost",
      [CHAMBER_SLUG_HEADER]: ISOLATION_CHAMBER_SLUG,
      [CHAMBER_SOURCE_HEADER]: "query",
    });

    const resPres = await getAuthMe();
    expect(resPres.status).toBe(200);
    const bodyPres = await resPres.json();
    expect(bodyPres.authenticated).toBe(true);
    expect(bodyPres.chamber.id).toBe(testChamberId);
  });

  it("requireAuth redireciona não-SUPER_ADMIN para /login?error=wrong_chamber quando currentChamber é null", async () => {
    mockState.cookieToken = presidentToken;
    mockState.requestHeaders = new Headers({
      [CHAMBER_HOST_HEADER]: "unknownchamber.org",
      [CHAMBER_SOURCE_HEADER]: "custom_domain",
    });

    await expect(requireAuth()).rejects.toMatchObject({
      location: "/login?error=wrong_chamber",
    });

    // SUPER_ADMIN continua autorizado
    mockState.cookieToken = superAdminToken;
    const session = await requireAuth();
    expect(session.role).toBe("SUPER_ADMIN");
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AsyncLocalStorage } from "node:async_hooks";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
} from "@/lib/tenant-edge";

const mockState = {
  cookieToken: null as string | null,
  requestHeaders: new Headers(),
};

const asyncMockContext = new AsyncLocalStorage<{
  cookieToken: string | null;
  requestHeaders: Headers;
}>();

vi.mock("next/headers", () => ({
  cookies: async () => {
    const store = asyncMockContext.getStore() ?? mockState;
    return {
      get: (name: string) =>
        name === SESSION_COOKIE_NAME && store.cookieToken
          ? { name, value: store.cookieToken }
          : undefined,
    };
  },
  headers: async () => (asyncMockContext.getStore() ?? mockState).requestHeaders,
}));

import {
  createUserSession,
  hashPassword,
  verifyActiveSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { canAccessPath, getRequiredRolesForPath } from "@/lib/rbac";
import {
  AdminChamberServiceError,
  normalizeCustomDomain,
} from "@/lib/admin/chambers";
import {
  DEFAULT_PNTP_CRITERIA_DEFS,
  buildDefaultPntpCriteria,
} from "@/lib/pntp/default-criteria";

import {
  GET as adminChambersGet,
  POST as adminChambersPost,
} from "@/app/api/admin/chambers/route";
import { PATCH as adminChamberPatch } from "@/app/api/admin/chambers/[id]/route";
import { GET as configGet } from "@/app/api/configuracoes/route";
import { POST as configUsersPost } from "@/app/api/configuracoes/users/route";
import { PATCH as configUserPatch } from "@/app/api/configuracoes/users/[id]/route";
import { POST as configCouncilorsPost } from "@/app/api/configuracoes/councilors/route";
import { PATCH as configCouncilorPatch } from "@/app/api/configuracoes/councilors/[id]/route";
import { PATCH as configChamberPatch } from "@/app/api/configuracoes/chamber/route";
import { PATCH as configRegimentPatch } from "@/app/api/configuracoes/regiment/route";
import { POST as authLoginPost } from "@/app/api/auth/login/route";

const PREFIX = "challenger-probe";
const SLUG_A = `${PREFIX}-a`;
const SLUG_B = `${PREFIX}-b`;
const CREATED_SLUGS = [
  SLUG_A,
  SLUG_B,
  `${PREFIX}-empty`,
  `${PREFIX}-space`,
  `${PREFIX}-upper`,
  `${PREFIX}-conflict1`,
  `${PREFIX}-conflict2`,
  `${PREFIX}-dom-a`,
  `${PREFIX}-dom-b`,
];

function makeReq(
  url: string,
  method: string,
  body?: unknown,
  headersInit?: Record<string, string>
): NextRequest {
  const headers = new Headers(headersInit);
  if (body !== undefined && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function setContext(token: string | null, chamberSlug?: string) {
  mockState.cookieToken = token;
  mockState.requestHeaders = new Headers(
    chamberSlug
      ? {
          [CHAMBER_HOST_HEADER]: "localhost",
          [CHAMBER_SLUG_HEADER]: chamberSlug,
          [CHAMBER_SOURCE_HEADER]: "query",
        }
      : {
          [CHAMBER_HOST_HEADER]: "localhost",
          [CHAMBER_SOURCE_HEADER]: "default",
        }
  );
}

function runWithContext<T>(
  token: string | null,
  chamberSlug: string | undefined,
  fn: () => Promise<T>
): Promise<T> {
  return asyncMockContext.run(
    {
      cookieToken: token,
      requestHeaders: new Headers(
        chamberSlug
          ? {
              [CHAMBER_HOST_HEADER]: "localhost",
              [CHAMBER_SLUG_HEADER]: chamberSlug,
              [CHAMBER_SOURCE_HEADER]: "query",
            }
          : {
              [CHAMBER_HOST_HEADER]: "localhost",
              [CHAMBER_SOURCE_HEADER]: "default",
            }
      ),
    },
    fn
  );
}

describe("Gate 2 Empirical Challenger — Probes", () => {
  let chamberAId = "";
  let chamberBId = "";
  let superAdminUserId = "";
  let superAdminToken = "";
  let adminAUserId = "";
  let adminAToken = "";
  let adminBUserId = "";
  let adminBToken = "";
  let councilorTargetUserAId = "";
  let councilorTargetUserA2Id = "";
  let councilorTargetUserA3Id = "";
  let councilorTargetUserBId = "";
  let councilorBId = "";

  const baseProvisionPayload = (slug: string, customDomain?: string | null) => ({
    name: `Câmara ${slug}`,
    officialName: `Poder Legislativo ${slug}`,
    cnpj: "12.345.678/0001-99",
    municipality: "Cidade Probe",
    state: "PI",
    slug,
    ...(customDomain !== undefined ? { customDomain } : {}),
    address: "Rua Central, 100",
    phone: "(86) 3222-0000",
    email: `contato@${slug}.pi.gov.br`,
    dpoName: "DPO Teste",
    dpoEmail: `dpo@${slug}.pi.gov.br`,
    councilorsCount: 9,
    createDefaultCommittees: true,
    adminUser: {
      name: `Admin ${slug}`,
      email: `admin@${slug}.pi.gov.br`,
      password: "AdminProbe@2026",
    },
  });

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: CREATED_SLUGS } },
    });

    const passwordHash = await hashPassword("SenhaProbe@2026");

    const chamberA = await prisma.chamber.create({
      data: {
        slug: SLUG_A,
        name: "Câmara Challenger A",
        officialName: "Poder Legislativo Challenger A",
        cnpj: "10.000.000/0001-10",
        municipality: "Cidade A",
        state: "PI",
        address: "Rua A, 1",
        phone: "(86) 3100-0001",
        email: "contato@a.pi.gov.br",
        dpoName: "DPO A",
        dpoEmail: "dpo@a.pi.gov.br",
        isActive: true,
      },
    });
    chamberAId = chamberA.id;

    const chamberB = await prisma.chamber.create({
      data: {
        slug: SLUG_B,
        name: "Câmara Challenger B",
        officialName: "Poder Legislativo Challenger B",
        cnpj: "20.000.000/0001-20",
        municipality: "Cidade B",
        state: "PI",
        address: "Rua B, 2",
        phone: "(86) 3200-0002",
        email: "contato@b.pi.gov.br",
        dpoName: "DPO B",
        dpoEmail: "dpo@b.pi.gov.br",
        isActive: true,
      },
    });
    chamberBId = chamberB.id;

    const superUser = await prisma.user.create({
      data: {
        chamberId: chamberAId,
        name: "Super Admin Probe",
        email: "super@probe-a.pi.gov.br",
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    superAdminUserId = superUser.id;
    superAdminToken = (
      await createUserSession({
        payload: {
          userId: superUser.id,
          chamberId: chamberAId,
          chamberSlug: SLUG_A,
          chamberCustomDomain: null,
          role: "SUPER_ADMIN",
          name: superUser.name,
          email: superUser.email,
          councilorId: null,
        },
      })
    ).token;

    const adminA = await prisma.user.create({
      data: {
        chamberId: chamberAId,
        name: "Admin A Probe",
        email: "admin@probe-a.pi.gov.br",
        passwordHash,
        role: "CHAMBER_ADMIN",
        isActive: true,
      },
    });
    adminAUserId = adminA.id;
    adminAToken = (
      await createUserSession({
        payload: {
          userId: adminA.id,
          chamberId: chamberAId,
          chamberSlug: SLUG_A,
          chamberCustomDomain: null,
          role: "CHAMBER_ADMIN",
          name: adminA.name,
          email: adminA.email,
          councilorId: null,
        },
      })
    ).token;

    const adminB = await prisma.user.create({
      data: {
        chamberId: chamberBId,
        name: "Admin B Probe",
        email: "admin@probe-b.pi.gov.br",
        passwordHash,
        role: "CHAMBER_ADMIN",
        isActive: true,
      },
    });
    adminBUserId = adminB.id;
    adminBToken = (
      await createUserSession({
        payload: {
          userId: adminB.id,
          chamberId: chamberBId,
          chamberSlug: SLUG_B,
          chamberCustomDomain: null,
          role: "CHAMBER_ADMIN",
          name: adminB.name,
          email: adminB.email,
          councilorId: null,
        },
      })
    ).token;

    const uA1 = await prisma.user.create({
      data: {
        chamberId: chamberAId,
        name: "Vereador Candidato 1",
        email: "ver1@probe-a.pi.gov.br",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });
    councilorTargetUserAId = uA1.id;

    const uA2 = await prisma.user.create({
      data: {
        chamberId: chamberAId,
        name: "Vereador Candidato 2",
        email: "ver2@probe-a.pi.gov.br",
        passwordHash,
        role: "COUNCILOR",
        isActive: true,
      },
    });
    councilorTargetUserA2Id = uA2.id;

    const uA3 = await prisma.user.create({
      data: {
        chamberId: chamberAId,
        name: "Vereador Candidato 3",
        email: "ver3@probe-a.pi.gov.br",
        passwordHash,
        role: "COUNCILOR",
        isActive: true,
      },
    });
    councilorTargetUserA3Id = uA3.id;

    const uB1 = await prisma.user.create({
      data: {
        chamberId: chamberBId,
        name: "Vereador B1",
        email: "ver1@probe-b.pi.gov.br",
        passwordHash,
        role: "COUNCILOR",
        isActive: true,
      },
    });
    councilorTargetUserBId = uB1.id;

    const cB = await prisma.councilorProfile.create({
      data: {
        chamberId: chamberBId,
        userId: uB1.id,
        parliamentaryName: "Ver. B1",
        party: "PSD",
        legislature: "2025-2028",
        boardRole: "NONE",
        isPartyLeader: false,
        mandateStart: new Date("2025-01-01T00:00:00Z"),
        mandateEnd: new Date("2028-12-31T23:59:59Z"),
        isActive: true,
      },
    });
    councilorBId = cB.id;
  });

  beforeEach(() => {
    setContext(null);
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: CREATED_SLUGS } },
    });
    await prisma.$disconnect();
  });

  describe("1. Boundary & Normalization Probes", () => {
    it("normalizes and rejects invalid customDomain inputs in normalizeCustomDomain", () => {
      expect(normalizeCustomDomain(undefined)).toBeNull();
      expect(normalizeCustomDomain(null)).toBeNull();
      expect(normalizeCustomDomain("")).toBeNull();
      expect(normalizeCustomDomain("   ")).toBeNull();
      expect(normalizeCustomDomain("HTTPS://Camara.Teste.GOV.BR/")).toBe(
        "camara.teste.gov.br"
      );

      for (const invalid of [
        "localhost",
        "127.0.0.1",
        "camara.org:3000",
        "semponto",
        "https://",
        "camara invalida.org",
      ]) {
        expect(() => normalizeCustomDomain(invalid)).toThrow(
          AdminChamberServiceError
        );
      }
    });

    it("enforces customDomain normalization and case-insensitive uniqueness in PostgreSQL via API", async () => {
      setContext(superAdminToken);

      // "" and "   " normalize to null and do not collide
      const resEmpty = await adminChambersPost(
        makeReq(
          "http://localhost/api/admin/chambers",
          "POST",
          baseProvisionPayload(`${PREFIX}-empty`, "")
        )
      );
      expect(resEmpty.status).toBe(201);
      const bodyEmpty = await resEmpty.json();
      expect(bodyEmpty.chamber.customDomain).toBeNull();

      const resSpace = await adminChambersPost(
        makeReq(
          "http://localhost/api/admin/chambers",
          "POST",
          baseProvisionPayload(`${PREFIX}-space`, "   ")
        )
      );
      expect(resSpace.status).toBe(201);
      const bodySpace = await resSpace.json();
      expect(bodySpace.chamber.customDomain).toBeNull();

      // "HTTPS://Camara.Teste.GOV.BR/" -> "camara.teste.gov.br"
      const resUpper = await adminChambersPost(
        makeReq(
          "http://localhost/api/admin/chambers",
          "POST",
          baseProvisionPayload(
            `${PREFIX}-upper`,
            "HTTPS://Camara.Teste.GOV.BR/"
          )
        )
      );
      expect(resUpper.status).toBe(201);
      const bodyUpper = await resUpper.json();
      expect(bodyUpper.chamber.customDomain).toBe("camara.teste.gov.br");

      // Invalid customDomain inputs -> 400
      for (const invalid of [
        "localhost",
        "127.0.0.1",
        "camara.org:3000",
        "semponto",
      ]) {
        const resBad = await adminChambersPost(
          makeReq(
            "http://localhost/api/admin/chambers",
            "POST",
            baseProvisionPayload(`${PREFIX}-conflict1`, invalid)
          )
        );
        expect(resBad.status).toBe(400);
      }

      // Case-insensitive conflict: CAMARA.ORG vs camara.org
      const resDomA = await adminChambersPost(
        makeReq(
          "http://localhost/api/admin/chambers",
          "POST",
          baseProvisionPayload(`${PREFIX}-dom-a`, "CAMARA.ORG")
        )
      );
      expect(resDomA.status).toBe(201);
      const bodyDomA = await resDomA.json();
      expect(bodyDomA.chamber.customDomain).toBe("camara.org");

      const resDomBConflict = await adminChambersPost(
        makeReq(
          "http://localhost/api/admin/chambers",
          "POST",
          baseProvisionPayload(`${PREFIX}-dom-b`, "camara.org")
        )
      );
      expect(resDomBConflict.status).toBe(409);

      // PATCH conflict check
      const resPatchConflict = await adminChamberPatch(
        makeReq(
          `http://localhost/api/admin/chambers/${bodyEmpty.chamber.id}`,
          "PATCH",
          { customDomain: "CAMARA.ORG" }
        ),
        { params: Promise.resolve({ id: bodyEmpty.chamber.id }) }
      );
      expect(resPatchConflict.status).toBe(409);

      // Even if DB holds uppercase customDomain directly, insensitive check catches it
      await prisma.chamber.update({
        where: { id: bodyDomA.chamber.id },
        data: { customDomain: "UPPER.CASE.ORG" },
      });
      const resPatchInsensitive = await adminChamberPatch(
        makeReq(
          `http://localhost/api/admin/chambers/${bodyEmpty.chamber.id}`,
          "PATCH",
          { customDomain: "upper.case.org" }
        ),
        { params: Promise.resolve({ id: bodyEmpty.chamber.id }) }
      );
      expect(resPatchInsensitive.status).toBe(409);
    });
  });

  describe("2. RBAC & Privilege Escalation Probes", () => {
    it("matches exact RBAC route ordering for admin, configuracoes and dashboard", () => {
      expect(getRequiredRolesForPath("/dashboard/admin")).toEqual(["SUPER_ADMIN"]);
      expect(getRequiredRolesForPath("/dashboard/admin/camaras")).toEqual([
        "SUPER_ADMIN",
      ]);
      expect(getRequiredRolesForPath("/api/admin/chambers")).toEqual([
        "SUPER_ADMIN",
      ]);
      expect(getRequiredRolesForPath("/dashboard/configuracoes")).toEqual([
        "SUPER_ADMIN",
        "CHAMBER_ADMIN",
      ]);
      expect(getRequiredRolesForPath("/api/configuracoes")).toEqual([
        "SUPER_ADMIN",
        "CHAMBER_ADMIN",
      ]);
      expect(getRequiredRolesForPath("/api/configuracoes/users")).toEqual([
        "SUPER_ADMIN",
        "CHAMBER_ADMIN",
      ]);
      expect(getRequiredRolesForPath("/dashboard")?.length).toBe(10);

      expect(canAccessPath("CHAMBER_ADMIN", "/dashboard/admin")).toBe(false);
      expect(canAccessPath("CHAMBER_ADMIN", "/dashboard/admin/camaras")).toBe(
        false
      );
      expect(canAccessPath("CHAMBER_ADMIN", "/api/admin/chambers")).toBe(false);
      expect(canAccessPath("CHAMBER_ADMIN", "/dashboard/configuracoes")).toBe(
        true
      );
      expect(canAccessPath("CHAMBER_ADMIN", "/api/configuracoes")).toBe(true);
      expect(canAccessPath("CHAMBER_ADMIN", "/api/configuracoes/users")).toBe(
        true
      );
      expect(canAccessPath("CHAMBER_ADMIN", "/dashboard")).toBe(true);
      expect(canAccessPath("PRESIDENT", "/dashboard/configuracoes")).toBe(false);
      expect(canAccessPath("COUNCILOR", "/api/configuracoes/users")).toBe(false);
      expect(canAccessPath("SUPER_ADMIN", "/dashboard/admin/camaras")).toBe(true);
    });

    it("blocks CHAMBER_ADMIN from /api/admin/* and from creating/promoting/editing/linking SUPER_ADMIN", async () => {
      // Unauthenticated -> 401
      setContext(null);
      expect((await adminChambersGet()).status).toBe(401);
      expect(
        (
          await adminChambersPost(
            makeReq("http://localhost/api/admin/chambers", "POST", {})
          )
        ).status
      ).toBe(401);

      // CHAMBER_ADMIN -> 403 on admin routes
      setContext(adminAToken, SLUG_A);
      expect((await adminChambersGet()).status).toBe(403);
      expect(
        (
          await adminChambersPost(
            makeReq(
              "http://localhost/api/admin/chambers",
              "POST",
              baseProvisionPayload(`${PREFIX}-conflict2`)
            )
          )
        ).status
      ).toBe(403);
      expect(
        (
          await adminChamberPatch(
            makeReq(
              `http://localhost/api/admin/chambers/${chamberBId}`,
              "PATCH",
              { name: "Hack" }
            ),
            { params: Promise.resolve({ id: chamberBId }) }
          )
        ).status
      ).toBe(403);

      // CHAMBER_ADMIN creating SUPER_ADMIN -> 403
      const resCreateSuper = await configUsersPost(
        makeReq("http://localhost/api/configuracoes/users", "POST", {
          name: "Tentativa Super",
          email: "fake-super@probe-a.pi.gov.br",
          password: "Password@123",
          role: "SUPER_ADMIN",
        })
      );
      expect(resCreateSuper.status).toBe(403);

      // CHAMBER_ADMIN promoting COUNCILOR to SUPER_ADMIN -> 403
      const resPromote = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${councilorTargetUserA2Id}`,
          "PATCH",
          { role: "SUPER_ADMIN" }
        ),
        { params: Promise.resolve({ id: councilorTargetUserA2Id }) }
      );
      expect(resPromote.status).toBe(403);

      // CHAMBER_ADMIN editing existing SUPER_ADMIN -> 403
      const resEditSuper = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${superAdminUserId}`,
          "PATCH",
          { name: "Super Editado" }
        ),
        { params: Promise.resolve({ id: superAdminUserId }) }
      );
      expect(resEditSuper.status).toBe(403);

      // CHAMBER_ADMIN linking CouncilorProfile to SUPER_ADMIN -> 403
      const resLinkSuper = await configCouncilorsPost(
        makeReq("http://localhost/api/configuracoes/councilors", "POST", {
          userId: superAdminUserId,
          parliamentaryName: "Ver. Super",
          party: "MDB",
          boardRole: "NONE",
          isPartyLeader: false,
          legislature: "2025-2028",
        })
      );
      expect(resLinkSuper.status).toBe(403);

      // CHAMBER_ADMIN editing existing CouncilorProfile linked to SUPER_ADMIN -> 403
      const superProfile = await prisma.councilorProfile.create({
        data: {
          chamberId: chamberAId,
          userId: superAdminUserId,
          parliamentaryName: "Ver. Super Seed",
          party: "MDB",
          legislature: "2025-2028",
          boardRole: "NONE",
          isPartyLeader: false,
          mandateStart: new Date("2025-01-01T00:00:00Z"),
          mandateEnd: new Date("2028-12-31T23:59:59Z"),
          isActive: true,
        },
      });
      try {
        const resEditSuperCouncilor = await configCouncilorPatch(
          makeReq(
            `http://localhost/api/configuracoes/councilors/${superProfile.id}`,
            "PATCH",
            { party: "PT" }
          ),
          { params: Promise.resolve({ id: superProfile.id }) }
        );
        expect(resEditSuperCouncilor.status).toBe(403);
      } finally {
        await prisma.councilorProfile.delete({ where: { id: superProfile.id } });
      }
    });

    it("blocks cross-chamber modifications, self-deactivation/demotion, and SUPER_ADMIN suspending own chamber", async () => {
      setContext(adminAToken, SLUG_A);

      // Cross-chamber PATCH user -> 404
      const resCrossUser = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${adminBUserId}`,
          "PATCH",
          { name: "Invasão" }
        ),
        { params: Promise.resolve({ id: adminBUserId }) }
      );
      expect(resCrossUser.status).toBe(404);

      // Cross-chamber PATCH councilor -> 404
      const resCrossCouncilor = await configCouncilorPatch(
        makeReq(
          `http://localhost/api/configuracoes/councilors/${councilorBId}`,
          "PATCH",
          { party: "PT" }
        ),
        { params: Promise.resolve({ id: councilorBId }) }
      );
      expect(resCrossCouncilor.status).toBe(404);

      // Cross-chamber POST councilor with user from B -> 404
      const resCrossCreateCouncilor = await configCouncilorsPost(
        makeReq("http://localhost/api/configuracoes/councilors", "POST", {
          userId: councilorTargetUserBId,
          parliamentaryName: "Invasor B",
          party: "PT",
          boardRole: "NONE",
          isPartyLeader: false,
          legislature: "2025-2028",
        })
      );
      expect(resCrossCreateCouncilor.status).toBe(404);

      // Self-deactivation -> 400
      const resSelfDeactivate = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${adminAUserId}`,
          "PATCH",
          { isActive: false }
        ),
        { params: Promise.resolve({ id: adminAUserId }) }
      );
      expect(resSelfDeactivate.status).toBe(400);

      // Self-role change -> 400
      const resSelfRole = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${adminAUserId}`,
          "PATCH",
          { role: "COUNCILOR" }
        ),
        { params: Promise.resolve({ id: adminAUserId }) }
      );
      expect(resSelfRole.status).toBe(400);

      // SUPER_ADMIN trying to suspend own chamber -> 409
      setContext(superAdminToken);
      const resSelfSuspend = await adminChamberPatch(
        makeReq(
          `http://localhost/api/admin/chambers/${chamberAId}`,
          "PATCH",
          { isActive: false }
        ),
        { params: Promise.resolve({ id: chamberAId }) }
      );
      expect(resSelfSuspend.status).toBe(409);

      // SUPER_ADMIN suspending Chamber B revokes Admin B session & blocks login
      const resSuspendB = await adminChamberPatch(
        makeReq(
          `http://localhost/api/admin/chambers/${chamberBId}`,
          "PATCH",
          { isActive: false }
        ),
        { params: Promise.resolve({ id: chamberBId }) }
      );
      expect(resSuspendB.status).toBe(200);
      const suspendBody = await resSuspendB.json();
      expect(suspendBody.revokedSessionsCount).toBeGreaterThanOrEqual(1);
      expect(await verifyActiveSessionToken(adminBToken)).toBeNull();

      const loginSuspended = await authLoginPost(
        makeReq(
          `http://localhost/api/auth/login?chamber=${SLUG_B}`,
          "POST",
          {
            email: "admin@probe-b.pi.gov.br",
            password: "SenhaProbe@2026",
          }
        )
      );
      expect(loginSuspended.status).toBe(404);
    });
  });

  describe("3. Concurrency, Transaction, PIN & Secret Hygiene Probes", () => {
    it("enforces single active PRESIDENT sequentially AND tests concurrent POST/PATCH race condition", async () => {
      setContext(adminAToken, SLUG_A);

      // CONCURRENCY PROBE: two simultaneous POSTs trying to create PRESIDENT
      const [r1, r2] = await Promise.all([
        configCouncilorsPost(
          makeReq("http://localhost/api/configuracoes/councilors", "POST", {
            userId: councilorTargetUserAId,
            parliamentaryName: "Ver. Pres 1",
            party: "MDB",
            boardRole: "PRESIDENT",
            isPartyLeader: false,
            legislature: "2025-2028",
            votingPin: "654321",
          })
        ),
        configCouncilorsPost(
          makeReq("http://localhost/api/configuracoes/councilors", "POST", {
            userId: councilorTargetUserA2Id,
            parliamentaryName: "Ver. Pres 2",
            party: "PT",
            boardRole: "PRESIDENT",
            isPartyLeader: false,
            legislature: "2025-2028",
            votingPin: "112233",
          })
        ),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      const activePresidentsAfterConcurrent =
        await prisma.councilorProfile.count({
          where: {
            chamberId: chamberAId,
            boardRole: "PRESIDENT",
            isActive: true,
          },
        });
      expect(statuses).toEqual([201, 409]);
      expect(activePresidentsAfterConcurrent).toBe(1);
    });

    it("enforces single active PRESIDENT under concurrent PATCH /api/configuracoes/councilors/[id]", async () => {
      setContext(adminAToken, SLUG_A);

      await prisma.councilorProfile.deleteMany({
        where: { chamberId: chamberAId },
      });

      const c1 = await prisma.councilorProfile.create({
        data: {
          chamberId: chamberAId,
          userId: councilorTargetUserAId,
          parliamentaryName: "Ver. Patch 1",
          party: "MDB",
          legislature: "2025-2028",
          boardRole: "NONE",
          isPartyLeader: false,
          mandateStart: new Date("2025-01-01T00:00:00Z"),
          mandateEnd: new Date("2028-12-31T23:59:59Z"),
          isActive: true,
        },
      });
      const c2 = await prisma.councilorProfile.create({
        data: {
          chamberId: chamberAId,
          userId: councilorTargetUserA2Id,
          parliamentaryName: "Ver. Patch 2",
          party: "PT",
          legislature: "2025-2028",
          boardRole: "NONE",
          isPartyLeader: false,
          mandateStart: new Date("2025-01-01T00:00:00Z"),
          mandateEnd: new Date("2028-12-31T23:59:59Z"),
          isActive: true,
        },
      });

      const [p1, p2] = await Promise.all([
        configCouncilorPatch(
          makeReq(
            `http://localhost/api/configuracoes/councilors/${c1.id}`,
            "PATCH",
            { boardRole: "PRESIDENT" }
          ),
          { params: Promise.resolve({ id: c1.id }) }
        ),
        configCouncilorPatch(
          makeReq(
            `http://localhost/api/configuracoes/councilors/${c2.id}`,
            "PATCH",
            { boardRole: "PRESIDENT" }
          ),
          { params: Promise.resolve({ id: c2.id }) }
        ),
      ]);

      const patchStatuses = [p1.status, p2.status].sort((a, b) => a - b);
      const activePresidents = await prisma.councilorProfile.count({
        where: {
          chamberId: chamberAId,
          boardRole: "PRESIDENT",
          isActive: true,
        },
      });
      expect(patchStatuses).toEqual([200, 409]);
      expect(activePresidents).toBe(1);
    });

    it("handles concurrent PRESIDENT updates across distinct chambers and on the same councilor without deadlock", async () => {
      // Reactivate chamberB (suspended in section 2) and create a fresh session for Admin B
      await prisma.chamber.update({
        where: { id: chamberBId },
        data: { isActive: true },
      });
      const freshAdminBToken = (
        await createUserSession({
          payload: {
            userId: adminBUserId,
            chamberId: chamberBId,
            chamberSlug: SLUG_B,
            chamberCustomDomain: null,
            role: "CHAMBER_ADMIN",
            name: "Admin B Probe",
            email: "admin@probe-b.pi.gov.br",
            councilorId: null,
          },
        })
      ).token;

      // Prepare Chamber A with 1 clean councilor (none PRESIDENT) and Chamber B with councilorBId (none PRESIDENT)
      await prisma.councilorProfile.deleteMany({
        where: { chamberId: chamberAId },
      });
      const cA = await prisma.councilorProfile.create({
        data: {
          chamberId: chamberAId,
          userId: councilorTargetUserAId,
          parliamentaryName: "Ver. Cross A",
          party: "MDB",
          legislature: "2025-2028",
          boardRole: "NONE",
          isPartyLeader: false,
          mandateStart: new Date("2025-01-01T00:00:00Z"),
          mandateEnd: new Date("2028-12-31T23:59:59Z"),
          isActive: true,
        },
      });

      // Concurrent PATCH on Chamber A & Chamber B simultaneously + second concurrent PATCH on same councilor cA
      const [resA1, resA2, resB] = await Promise.all([
        runWithContext(adminAToken, SLUG_A, () =>
          configCouncilorPatch(
            makeReq(
              `http://localhost/api/configuracoes/councilors/${cA.id}`,
              "PATCH",
              { boardRole: "PRESIDENT", party: "MDB-1" }
            ),
            { params: Promise.resolve({ id: cA.id }) }
          )
        ),
        runWithContext(adminAToken, SLUG_A, () =>
          configCouncilorPatch(
            makeReq(
              `http://localhost/api/configuracoes/councilors/${cA.id}`,
              "PATCH",
              { boardRole: "PRESIDENT", isPartyLeader: true }
            ),
            { params: Promise.resolve({ id: cA.id }) }
          )
        ),
        runWithContext(freshAdminBToken, SLUG_B, () =>
          configCouncilorPatch(
            makeReq(
              `http://localhost/api/configuracoes/councilors/${councilorBId}`,
              "PATCH",
              { boardRole: "PRESIDENT" }
            ),
            { params: Promise.resolve({ id: councilorBId }) }
          )
        ),
      ]);

      expect(resA1.status).toBe(200);
      expect(resA2.status).toBe(200);
      expect(resB.status).toBe(200);

      const presCountA = await prisma.councilorProfile.count({
        where: { chamberId: chamberAId, boardRole: "PRESIDENT", isActive: true },
      });
      const presCountB = await prisma.councilorProfile.count({
        where: { chamberId: chamberBId, boardRole: "PRESIDENT", isActive: true },
      });
      expect(presCountA).toBe(1);
      expect(presCountB).toBe(1);
    });

    it("handles sequential PRESIDENT lifecycle, votingPin edge cases, and AuditLog secret hygiene", async () => {
      setContext(adminAToken, SLUG_A);

      // Clean up councilors in A from previous test to run deterministic sequential probe
      await prisma.councilorProfile.deleteMany({
        where: { chamberId: chamberAId },
      });
      await prisma.user.updateMany({
        where: { chamberId: chamberAId },
        data: { pinHash: null },
      });

      // Invalid votingPin "abc" -> 400
      const resBadPin = await configCouncilorsPost(
        makeReq("http://localhost/api/configuracoes/councilors", "POST", {
          userId: councilorTargetUserAId,
          parliamentaryName: "Ver. Pres Sequencial",
          party: "MDB",
          boardRole: "PRESIDENT",
          isPartyLeader: false,
          legislature: "2025-2028",
          votingPin: "abc",
        })
      );
      expect(resBadPin.status).toBe(400);

      // Empty votingPin "" -> 201 no-op (pinHash stays null)
      const resPres1 = await configCouncilorsPost(
        makeReq("http://localhost/api/configuracoes/councilors", "POST", {
          userId: councilorTargetUserAId,
          parliamentaryName: "Ver. Pres 1",
          party: "MDB",
          boardRole: "PRESIDENT",
          isPartyLeader: false,
          legislature: "2025-2028",
          votingPin: "",
        })
      );
      expect(resPres1.status).toBe(201);
      const pres1Body = await resPres1.json();
      const pres1Id = pres1Body.councilor.id;
      const u1AfterEmpty = await prisma.user.findUniqueOrThrow({
        where: { id: councilorTargetUserAId },
      });
      expect(u1AfterEmpty.pinHash).toBeNull();

      // Second active PRESIDENT -> 409
      const resPres2Conflict = await configCouncilorsPost(
        makeReq("http://localhost/api/configuracoes/councilors", "POST", {
          userId: councilorTargetUserA2Id,
          parliamentaryName: "Ver. Pres 2",
          party: "PT",
          boardRole: "PRESIDENT",
          isPartyLeader: false,
          legislature: "2025-2028",
          votingPin: "654321",
        })
      );
      expect(resPres2Conflict.status).toBe(409);

      // Deactivate current PRESIDENT -> 200
      const resDeactPres1 = await configCouncilorPatch(
        makeReq(
          `http://localhost/api/configuracoes/councilors/${pres1Id}`,
          "PATCH",
          { isActive: false }
        ),
        { params: Promise.resolve({ id: pres1Id }) }
      );
      expect(resDeactPres1.status).toBe(200);

      // Now second PRESIDENT with valid PIN "654321" succeeds -> 201
      const resPres2Ok = await configCouncilorsPost(
        makeReq("http://localhost/api/configuracoes/councilors", "POST", {
          userId: councilorTargetUserA2Id,
          parliamentaryName: "Ver. Pres 2",
          party: "PT",
          boardRole: "PRESIDENT",
          isPartyLeader: false,
          legislature: "2025-2028",
          votingPin: "654321",
        })
      );
      expect(resPres2Ok.status).toBe(201);
      const pres2Body = await resPres2Ok.json();
      expect(JSON.stringify(pres2Body)).not.toContain("654321");
      expect(JSON.stringify(pres2Body)).not.toContain("pinHash");
      expect(JSON.stringify(pres2Body)).not.toContain("passwordHash");

      const u2AfterPin = await prisma.user.findUniqueOrThrow({
        where: { id: councilorTargetUserA2Id },
      });
      expect(u2AfterPin.pinHash).toBeTruthy();
      expect(u2AfterPin.pinHash).not.toBe("654321");
      expect(await verifyPassword("654321", u2AfterPin.pinHash!)).toBe(true);

      // Reactivate old PRESIDENT -> 409!
      const resReactivatePres1 = await configCouncilorPatch(
        makeReq(
          `http://localhost/api/configuracoes/councilors/${pres1Id}`,
          "PATCH",
          { isActive: true }
        ),
        { params: Promise.resolve({ id: pres1Id }) }
      );
      expect(resReactivatePres1.status).toBe(409);

      // Create user + reset password + inspect GET /api/configuracoes & AuditLog
      const resCreateU = await configUsersPost(
        makeReq("http://localhost/api/configuracoes/users", "POST", {
          name: "Secretaria Probe",
          email: "sec@probe-a.pi.gov.br",
          password: "SecretUserPass@999",
          role: "LEGISLATIVE_SECRETARY",
        })
      );
      expect(resCreateU.status).toBe(201);
      const createUBody = await resCreateU.json();
      expect(JSON.stringify(createUBody)).not.toContain("SecretUserPass@999");
      expect(JSON.stringify(createUBody)).not.toContain("passwordHash");

      const resPatchU = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${createUBody.user.id}`,
          "PATCH",
          { newPassword: "NewSecretPass@888" }
        ),
        { params: Promise.resolve({ id: createUBody.user.id }) }
      );
      expect(resPatchU.status).toBe(200);
      const patchUBody = await resPatchU.json();
      expect(JSON.stringify(patchUBody)).not.toContain("NewSecretPass@888");
      expect(JSON.stringify(patchUBody)).not.toContain("passwordHash");

      const resCfg = await configGet();
      expect(resCfg.status).toBe(200);
      const cfgBody = await resCfg.json();
      const cfgText = JSON.stringify(cfgBody);
      expect(cfgText).not.toContain("passwordHash");
      expect(cfgText).not.toContain("pinHash");
      expect(cfgText).not.toContain("654321");

      // Inspect AuditLog rows directly in PostgreSQL
      const createdChambers = await prisma.chamber.findMany({
        where: { slug: { in: CREATED_SLUGS } },
        select: { id: true },
      });
      const auditRows = await prisma.auditLog.findMany({
        where: { chamberId: { in: createdChambers.map((c) => c.id) } },
      });
      expect(auditRows.length).toBeGreaterThan(0);

      for (const row of auditRows) {
        const serialized = JSON.stringify({
          payloadJson: row.payloadJson,
          contextJson: row.contextJson,
        });
        expect(serialized).not.toContain("AdminProbe@2026");
        expect(serialized).not.toContain("SecretUserPass@999");
        expect(serialized).not.toContain("NewSecretPass@888");
        expect(serialized).not.toContain("654321");
        expect(serialized).not.toContain("passwordHash");
        expect(serialized).not.toContain("pinHash");
        expect(serialized).not.toMatch(/\$2[aby]\$/);
      }
    });

    it("confirms buildDefaultPntpCriteria matches original prisma/seed.ts counts (30 total: 7 ESSENTIAL, 21 MANDATORY, 2 RECOMMENDED)", () => {
      const criteria = buildDefaultPntpCriteria("chamber-dummy-id");
      expect(criteria).toHaveLength(30);

      const counts = criteria.reduce(
        (acc, c) => {
          acc[c.level] = (acc[c.level] ?? 0) + 1;
          return acc;
        },
        {} as Record<string, number>
      );
      expect(counts.ESSENTIAL).toBe(7);
      expect(counts.MANDATORY).toBe(21);
      expect(counts.RECOMMENDED).toBe(2);

      const expectedCodes = [
        "1.1",
        "1.2",
        "3.1",
        "4.1",
        "4.2",
        "4.3",
        "11.5",
        "1.4",
        "2.9",
        "5.1",
        "6.1",
        "8.1",
        "8.6",
        "9.3",
        "9.4",
        "12.1",
        "13.1",
        "14.1",
        "15.1",
        "20.1",
        "20.2",
        "20.3",
        "20.4",
        "20.5",
        "20.6",
        "20.7",
        "20.8",
        "20.9",
        "20.10",
        "20.11",
      ];
      expect(DEFAULT_PNTP_CRITERIA_DEFS.map((c) => c.code)).toEqual(
        expectedCodes
      );
    });

    it("verifies chamber/regiment updates, user deactivation session revocation, and provisioned admin login", async () => {
      setContext(adminAToken, SLUG_A);

      // PATCH /api/configuracoes/chamber: empty radarUrl preserves existing, websiteUrl="" -> null, ignores slug/customDomain/isActive
      const resChamberPatch = await configChamberPatch(
        makeReq("http://localhost/api/configuracoes/chamber", "PATCH", {
          radarUrl: "",
          websiteUrl: "",
          slug: "hacked-slug",
          customDomain: "hacked.org",
          isActive: false,
          dpoName: "Novo DPO Probe",
        })
      );
      expect(resChamberPatch.status).toBe(200);
      const chamberPatchBody = await resChamberPatch.json();
      expect(chamberPatchBody.chamber.radarUrl).toBe(
        "https://radardatransparencia.atricon.org.br/"
      );
      expect(chamberPatchBody.chamber.websiteUrl).toBeNull();
      expect(chamberPatchBody.chamber.slug).toBe(SLUG_A);
      expect(chamberPatchBody.chamber.customDomain).toBeNull();
      expect(chamberPatchBody.chamber.isActive).toBe(true);

      // PATCH /api/configuracoes/regiment: invalid CIDR -> 400, valid CIDR/GPS -> 200
      const resBadRegiment = await configRegimentPatch(
        makeReq("http://localhost/api/configuracoes/regiment", "PATCH", {
          plenaryWifiCidrs: ["not-a-cidr"],
        })
      );
      expect(resBadRegiment.status).toBe(400);

      const resOkRegiment = await configRegimentPatch(
        makeReq("http://localhost/api/configuracoes/regiment", "PATCH", {
          plenaryLatitude: -5.83,
          plenaryLongitude: -42.74,
          plenaryRadiusMeters: 200,
          plenaryWifiCidrs: ["192.168.1.0/24", "10.0.0.1"],
          qrRotationSeconds: 45,
        })
      );
      expect(resOkRegiment.status).toBe(200);
      const okRegBody = await resOkRegiment.json();
      expect(okRegBody.regimentConfig.plenaryRadiusMeters).toBe(200);

      // Provisioned admin login & user deactivation session revocation
      const loginProvisioned = await authLoginPost(
        makeReq(
          `http://localhost/api/auth/login?chamber=${PREFIX}-empty`,
          "POST",
          {
            email: `admin@${PREFIX}-empty.pi.gov.br`,
            password: "AdminProbe@2026",
          }
        )
      );
      expect(loginProvisioned.status).toBe(200);
      const sessionCookie = loginProvisioned.cookies.get(SESSION_COOKIE_NAME)?.value;
      expect(sessionCookie).toBeTruthy();
      expect(await verifyActiveSessionToken(sessionCookie!)).not.toBeNull();

      // Verify 4 committees (CLJRF mandatory first) and 30 criteria on provisioned chamber
      const emptyChamber = await prisma.chamber.findUniqueOrThrow({
        where: { slug: `${PREFIX}-empty` },
      });
      const committees = await prisma.committee.findMany({
        where: { chamberId: emptyChamber.id },
        orderBy: { orderIndex: "asc" },
      });
      expect(committees.map((c) => c.code)).toEqual([
        "CLJRF",
        "CFO",
        "COSPA",
        "CESAS",
      ]);
      expect(committees[0].isMandatoryFirst).toBe(true);
      const critCount = await prisma.pntpCriterion.count({
        where: { chamberId: emptyChamber.id },
      });
      expect(critCount).toBe(30);

      // Deactivating user A3 revokes active UserSession immediately
      const u3Token = (
        await createUserSession({
          payload: {
            userId: councilorTargetUserA3Id,
            chamberId: chamberAId,
            chamberSlug: SLUG_A,
            chamberCustomDomain: null,
            role: "COUNCILOR",
            name: "Vereador Candidato 3",
            email: "ver3@probe-a.pi.gov.br",
            councilorId: null,
          },
        })
      ).token;
      expect(await verifyActiveSessionToken(u3Token)).not.toBeNull();

      const resDeactU3 = await configUserPatch(
        makeReq(
          `http://localhost/api/configuracoes/users/${councilorTargetUserA3Id}`,
          "PATCH",
          { isActive: false }
        ),
        { params: Promise.resolve({ id: councilorTargetUserA3Id }) }
      );
      expect(resDeactU3.status).toBe(200);
      const deactU3Body = await resDeactU3.json();
      expect(deactU3Body.revokedSessionsCount).toBeGreaterThanOrEqual(1);
      expect(await verifyActiveSessionToken(u3Token)).toBeNull();
    });
  });
});

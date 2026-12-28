import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && mockState.cookieToken
        ? { name, value: mockState.cookieToken }
        : undefined,
  }),
  headers: async () => mockState.requestHeaders,
}));

import {
  createUserSession,
  hashPassword,
  verifyActiveSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { POST as loginPost } from "@/app/api/auth/login/route";
import {
  GET as adminChambersGet,
  POST as adminChambersPost,
} from "@/app/api/admin/chambers/route";
import { PATCH as adminChamberPatch } from "@/app/api/admin/chambers/[id]/route";
import { GET as settingsGet } from "@/app/api/configuracoes/route";
import { PATCH as settingsChamberPatch } from "@/app/api/configuracoes/chamber/route";
import { PATCH as settingsRegimentPatch } from "@/app/api/configuracoes/regiment/route";
import {
  GET as settingsUsersGet,
  POST as settingsUsersPost,
} from "@/app/api/configuracoes/users/route";
import { PATCH as settingsUserPatch } from "@/app/api/configuracoes/users/[id]/route";
import {
  GET as settingsCouncilorsGet,
  POST as settingsCouncilorsPost,
} from "@/app/api/configuracoes/councilors/route";
import { PATCH as settingsCouncilorPatch } from "@/app/api/configuracoes/councilors/[id]/route";

const HOST_CHAMBER_SLUG = "saas-qa-host-test";
const PROVISIONED_CHAMBER_SLUG = "saas-qa-provisioned-test";
const OTHER_CHAMBER_SLUG = "saas-qa-other-test";

const ADMIN_PASS_PLAIN = "AdminProvision@2026";
const USER_PASS_PLAIN = "ServidorNovo@2026";
const USER_NEW_PASS_PLAIN = "SenhaAlterada@2026";
const PIN_INITIAL_PLAIN = "2468";
const PIN_UPDATED_PLAIN = "9753";

function makeJsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function setTenantHeaders(slug: string) {
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
  });
}

function assertNoSecretsInPayload(payload: unknown, forbiddenPlainSecrets: string[]) {
  const serialized = JSON.stringify(payload);
  expect(serialized).not.toContain("passwordHash");
  expect(serialized).not.toContain("pinHash");
  for (const secret of forbiddenPlainSecrets) {
    expect(serialized).not.toContain(secret);
  }
}

describe("SaaS Super Admin, Provisionamento 1-Clique e Configurações da Câmara (PostgreSQL Real)", () => {
  let hostChamberId = "";
  let provisionedChamberId = "";
  let otherChamberId = "";

  let superAdminToken = "";
  let hostChamberAdminToken = "";
  let hostSuperAdminInProvisionedId = "";

  let otherChamberUserId = "";
  let otherChamberCouncilorId = "";

  beforeAll(async () => {
    await prisma.chamber.deleteMany({
      where: {
        slug: {
          in: [HOST_CHAMBER_SLUG, PROVISIONED_CHAMBER_SLUG, OTHER_CHAMBER_SLUG],
        },
      },
    });

    const hostChamber = await prisma.chamber.create({
      data: {
        slug: HOST_CHAMBER_SLUG,
        name: "Câmara Matriz QA",
        officialName: "Poder Legislativo Matriz QA",
        cnpj: "31.313.313/0001-31",
        municipality: "Matriz QA",
        state: "PI",
        address: "Rua Central, 10",
        phone: "(86) 3311-0000",
        email: "contato@matriz-qa.pi.gov.br",
        dpoName: "DPO Matriz QA",
        dpoEmail: "dpo@matriz-qa.pi.gov.br",
        isActive: true,
      },
    });
    hostChamberId = hostChamber.id;

    const otherChamber = await prisma.chamber.create({
      data: {
        slug: OTHER_CHAMBER_SLUG,
        name: "Câmara Externa QA",
        officialName: "Poder Legislativo Externa QA",
        cnpj: "41.414.414/0001-41",
        municipality: "Externa QA",
        state: "PI",
        address: "Rua Externa, 20",
        phone: "(86) 3411-0000",
        email: "contato@externa-qa.pi.gov.br",
        dpoName: "DPO Externa QA",
        dpoEmail: "dpo@externa-qa.pi.gov.br",
        isActive: true,
      },
    });
    otherChamberId = otherChamber.id;

    const baseHash = await hashPassword("QaBasePass@2026");

    const superUser = await prisma.user.create({
      data: {
        chamberId: hostChamberId,
        name: "Super Admin QA",
        email: "superadmin@matriz-qa.pi.gov.br",
        passwordHash: baseHash,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });

    superAdminToken = (
      await createUserSession({
        payload: {
          userId: superUser.id,
          chamberId: hostChamberId,
          chamberSlug: HOST_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "SUPER_ADMIN",
          name: superUser.name,
          email: superUser.email,
          councilorId: null,
        },
      })
    ).token;

    const hostAdmin = await prisma.user.create({
      data: {
        chamberId: hostChamberId,
        name: "Admin Matriz QA",
        email: "admin@matriz-qa.pi.gov.br",
        passwordHash: baseHash,
        role: "CHAMBER_ADMIN",
        isActive: true,
      },
    });

    hostChamberAdminToken = (
      await createUserSession({
        payload: {
          userId: hostAdmin.id,
          chamberId: hostChamberId,
          chamberSlug: HOST_CHAMBER_SLUG,
          chamberCustomDomain: null,
          role: "CHAMBER_ADMIN",
          name: hostAdmin.name,
          email: hostAdmin.email,
          councilorId: null,
        },
      })
    ).token;

    const otherUser = await prisma.user.create({
      data: {
        chamberId: otherChamberId,
        name: "Vereador Externa QA",
        email: "vereador@externa-qa.pi.gov.br",
        passwordHash: baseHash,
        role: "COUNCILOR",
        isActive: true,
      },
    });
    otherChamberUserId = otherUser.id;

    const otherCouncilor = await prisma.councilorProfile.create({
      data: {
        chamberId: otherChamberId,
        userId: otherUser.id,
        parliamentaryName: "Ver. Externo QA",
        party: "MDB",
        boardRole: "NONE",
        legislature: "2025-2028",
        mandateStart: new Date(Date.UTC(2025, 0, 1, 0, 0, 0)),
        mandateEnd: new Date(Date.UTC(2028, 11, 31, 23, 59, 59)),
        isActive: true,
      },
    });
    otherChamberCouncilorId = otherCouncilor.id;
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();
  });

  afterAll(async () => {
    const ids = [hostChamberId, provisionedChamberId, otherChamberId].filter(
      Boolean
    );
    if (ids.length > 0) {
      await prisma.chamber.deleteMany({
        where: { id: { in: ids } },
      });
    }
    await prisma.$disconnect();
  });

  it("exige autenticação (401) e perfil SUPER_ADMIN (403 para CHAMBER_ADMIN) em /api/admin/chambers e /api/admin/chambers/[id]", async () => {
    // 1. Sem sessão -> 401
    mockState.cookieToken = null;
    const unauthGet = await adminChambersGet();
    expect(unauthGet.status).toBe(401);

    const unauthPost = await adminChambersPost(
      makeJsonRequest("http://localhost/api/admin/chambers", "POST", {})
    );
    expect(unauthPost.status).toBe(401);

    const unauthPatch = await adminChamberPatch(
      makeJsonRequest(`http://localhost/api/admin/chambers/${otherChamberId}`, "PATCH", {
        isActive: false,
      }),
      { params: Promise.resolve({ id: otherChamberId }) }
    );
    expect(unauthPatch.status).toBe(401);

    // 2. CHAMBER_ADMIN -> 403
    mockState.cookieToken = hostChamberAdminToken;
    const forbiddenGet = await adminChambersGet();
    expect(forbiddenGet.status).toBe(403);

    const forbiddenPost = await adminChambersPost(
      makeJsonRequest("http://localhost/api/admin/chambers", "POST", {
        slug: "nao-autorizado",
      })
    );
    expect(forbiddenPost.status).toBe(403);

    const forbiddenPatch = await adminChamberPatch(
      makeJsonRequest(`http://localhost/api/admin/chambers/${otherChamberId}`, "PATCH", {
        isActive: false,
      }),
      { params: Promise.resolve({ id: otherChamberId }) }
    );
    expect(forbiddenPatch.status).toBe(403);
  });

  it("SUPER_ADMIN provisiona nova Câmara em 1 clique com customDomain='' -> null, Regimento, 4 Comissões (CLJRF 1ª), 30 PNTP (7 Essenciais) e login válido", async () => {
    mockState.cookieToken = superAdminToken;

    const res = await adminChambersPost(
      makeJsonRequest("http://localhost/api/admin/chambers", "POST", {
        name: "Câmara Municipal Provisionada QA",
        officialName: "Poder Legislativo Municipal Provisionado QA - PI",
        cnpj: "51.515.515/0001-51",
        municipality: "Cidade Nova QA",
        state: "pi",
        slug: PROVISIONED_CHAMBER_SLUG,
        customDomain: "",
        address: "Praça da Matriz, 100, Centro",
        phone: "(89) 3555-0000",
        email: "contato@cidadenova-qa.pi.gov.br",
        dpoName: "Encarregado QA",
        dpoEmail: "dpo@cidadenova-qa.pi.gov.br",
        councilorsCount: 9,
        plenaryLatitude: -5.9,
        plenaryLongitude: -42.8,
        plenaryRadiusMeters: 180,
        plenaryWifiCidrs: ["127.0.0.1/32", "10.20.0.0/24"],
        createDefaultCommittees: true,
        adminUser: {
          name: "Admin Provisionado QA",
          email: "admin@cidadenova-qa.pi.gov.br",
          password: ADMIN_PASS_PLAIN,
        },
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    assertNoSecretsInPayload(body, [ADMIN_PASS_PLAIN]);

    expect(body.chamber.slug).toBe(PROVISIONED_CHAMBER_SLUG);
    expect(body.chamber.customDomain).toBeNull();
    expect(body.chamber.state).toBe("PI");
    expect(body.createdCommitteesCount).toBe(4);
    expect(body.createdCriteriaCount).toBe(30);
    expect(body.adminUser.role).toBe("CHAMBER_ADMIN");
    expect(body.adminUser.email).toBe("admin@cidadenova-qa.pi.gov.br");

    provisionedChamberId = body.chamber.id;

    // Verifica no PostgreSQL: ChamberRegimentConfig
    const regiment = await prisma.chamberRegimentConfig.findUnique({
      where: { chamberId: provisionedChamberId },
    });
    expect(regiment).not.toBeNull();
    expect(regiment?.councilorsCount).toBe(9);
    expect(regiment?.plenaryRadiusMeters).toBe(180);

    // Verifica 4 Comissões Permanentes (CLJRF com isMandatoryFirst: true)
    const committees = await prisma.committee.findMany({
      where: { chamberId: provisionedChamberId },
      orderBy: { orderIndex: "asc" },
    });
    expect(committees).toHaveLength(4);
    expect(committees.map((c) => c.code)).toEqual(["CLJRF", "CFO", "COSPA", "CESAS"]);
    expect(committees[0].isMandatoryFirst).toBe(true);
    expect(committees[1].isMandatoryFirst).toBe(false);

    // Verifica 30 critérios PNTP incluindo os 7 Essenciais
    const criteria = await prisma.pntpCriterion.findMany({
      where: { chamberId: provisionedChamberId },
    });
    expect(criteria).toHaveLength(30);
    const essentialCodes = criteria
      .filter((c) => c.level === "ESSENTIAL")
      .map((c) => c.code)
      .sort();
    expect(essentialCodes).toEqual(["1.1", "1.2", "11.5", "3.1", "4.1", "4.2", "4.3"]);

    // GET /api/admin/chambers retorna contrato com _count.councilors
    const listRes = await adminChambersGet();
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    const found = listBody.chambers.find(
      (c: { id: string }) => c.id === provisionedChamberId
    );
    expect(found).toBeDefined();
    expect(found._count).toEqual({
      users: 1,
      councilors: 0,
      propositions: 0,
    });

    // Usuário CHAMBER_ADMIN recém-criado autentica com sucesso em POST /api/auth/login
    const loginRes = await loginPost(
      makeJsonRequest("http://localhost/api/auth/login", "POST", {
        email: "admin@cidadenova-qa.pi.gov.br",
        password: ADMIN_PASS_PLAIN,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
      })
    );
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    assertNoSecretsInPayload(loginBody, [ADMIN_PASS_PLAIN]);
    expect(loginBody.user.role).toBe("CHAMBER_ADMIN");
    expect(loginBody.user.chamberId).toBe(provisionedChamberId);
  });

  it("suspender Câmara revoga UserSessions ativas, invalida token, bloqueia login; bloqueia 409 auto-suspensão do SUPER_ADMIN; permite reativar", async () => {
    // Cria sessão ativa para o CHAMBER_ADMIN da Câmara provisionada
    const provisionedAdmin = await prisma.user.findUniqueOrThrow({
      where: {
        chamberId_email: {
          chamberId: provisionedChamberId,
          email: "admin@cidadenova-qa.pi.gov.br",
        },
      },
    });

    const activeSession = await createUserSession({
      payload: {
        userId: provisionedAdmin.id,
        chamberId: provisionedChamberId,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
        chamberCustomDomain: null,
        role: "CHAMBER_ADMIN",
        name: provisionedAdmin.name,
        email: provisionedAdmin.email,
        councilorId: null,
      },
    });

    expect(await verifyActiveSessionToken(activeSession.token)).not.toBeNull();

    // SUPER_ADMIN tentando suspender a própria Câmara vinculada -> 409
    mockState.cookieToken = superAdminToken;
    const selfSuspendRes = await adminChamberPatch(
      makeJsonRequest(
        `http://localhost/api/admin/chambers/${hostChamberId}`,
        "PATCH",
        { isActive: false }
      ),
      { params: Promise.resolve({ id: hostChamberId }) }
    );
    expect(selfSuspendRes.status).toBe(409);

    // SUPER_ADMIN suspende a Câmara provisionada
    const suspendRes = await adminChamberPatch(
      makeJsonRequest(
        `http://localhost/api/admin/chambers/${provisionedChamberId}`,
        "PATCH",
        { isActive: false }
      ),
      { params: Promise.resolve({ id: provisionedChamberId }) }
    );
    expect(suspendRes.status).toBe(200);
    const suspendBody = await suspendRes.json();
    expect(suspendBody.chamber.isActive).toBe(false);
    expect(suspendBody.revokedSessionsCount).toBeGreaterThanOrEqual(1);

    // Token anteriormente válido agora está invalidado
    expect(await verifyActiveSessionToken(activeSession.token)).toBeNull();

    // Novo login na Câmara suspensa é bloqueado (404 Câmara não encontrada ou inativa)
    const blockedLogin = await loginPost(
      makeJsonRequest("http://localhost/api/auth/login", "POST", {
        email: "admin@cidadenova-qa.pi.gov.br",
        password: ADMIN_PASS_PLAIN,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
      })
    );
    expect(blockedLogin.status).toBe(404);

    // Reativa a Câmara -> login volta a funcionar
    const reactivateRes = await adminChamberPatch(
      makeJsonRequest(
        `http://localhost/api/admin/chambers/${provisionedChamberId}`,
        "PATCH",
        { isActive: true }
      ),
      { params: Promise.resolve({ id: provisionedChamberId }) }
    );
    expect(reactivateRes.status).toBe(200);
    const reactivateBody = await reactivateRes.json();
    expect(reactivateBody.chamber.isActive).toBe(true);
    expect(reactivateBody.revokedSessionsCount).toBe(0);

    const allowedLogin = await loginPost(
      makeJsonRequest("http://localhost/api/auth/login", "POST", {
        email: "admin@cidadenova-qa.pi.gov.br",
        password: ADMIN_PASS_PLAIN,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
      })
    );
    expect(allowedLogin.status).toBe(200);
  });

  it("CHAMBER_ADMIN edita dados/DPO (preservando radarUrl), regimento/GPS, cria usuário/vereador com PIN hasheado, e respeita isolamento e bloqueios", async () => {
    const provisionedAdmin = await prisma.user.findUniqueOrThrow({
      where: {
        chamberId_email: {
          chamberId: provisionedChamberId,
          email: "admin@cidadenova-qa.pi.gov.br",
        },
      },
    });

    // Cria também um SUPER_ADMIN dentro da Câmara provisionada para testar bloqueio de edição pelo CHAMBER_ADMIN
    const superInProv = await prisma.user.create({
      data: {
        chamberId: provisionedChamberId,
        name: "Super Interno Prov",
        email: "super-interno@cidadenova-qa.pi.gov.br",
        passwordHash: await hashPassword("SuperProv@2026"),
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    hostSuperAdminInProvisionedId = superInProv.id;

    const provisionedAdminSession = await createUserSession({
      payload: {
        userId: provisionedAdmin.id,
        chamberId: provisionedChamberId,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
        chamberCustomDomain: null,
        role: "CHAMBER_ADMIN",
        name: provisionedAdmin.name,
        email: provisionedAdmin.email,
        councilorId: null,
      },
    });

    mockState.cookieToken = provisionedAdminSession.token;
    setTenantHeaders(PROVISIONED_CHAMBER_SLUG);

    // 1. GET /api/configuracoes retorna snapshot isolado
    const snapRes = await settingsGet();
    expect(snapRes.status).toBe(200);
    const snapBody = await snapRes.json();
    assertNoSecretsInPayload(snapBody, [ADMIN_PASS_PLAIN]);
    expect(snapBody.chamber.id).toBe(provisionedChamberId);
    expect(snapBody.users.every((u: { chamberId: string }) => u.chamberId === provisionedChamberId)).toBe(true);

    // 2. PATCH /api/configuracoes/chamber preserva radarUrl quando enviado "" e atualiza DPO
    const originalRadarUrl = snapBody.chamber.radarUrl;
    const chamberPatchRes = await settingsChamberPatch(
      makeJsonRequest("http://localhost/api/configuracoes/chamber", "PATCH", {
        name: "Câmara Municipal Nova QA Editada",
        dpoName: "Novo Encarregado DPO",
        dpoEmail: "novo-dpo@cidadenova-qa.pi.gov.br",
        radarUrl: "",
        websiteUrl: "",
        primaryColor: "#123456",
      })
    );
    expect(chamberPatchRes.status).toBe(200);
    const chamberPatchBody = await chamberPatchRes.json();
    expect(chamberPatchBody.chamber.name).toBe("Câmara Municipal Nova QA Editada");
    expect(chamberPatchBody.chamber.dpoName).toBe("Novo Encarregado DPO");
    expect(chamberPatchBody.chamber.radarUrl).toBe(originalRadarUrl);
    expect(chamberPatchBody.chamber.websiteUrl).toBeNull();
    expect(chamberPatchBody.chamber.primaryColor).toBe("#123456");

    // 3. PATCH /api/configuracoes/regiment atualiza parâmetros e GPS/Wi-Fi
    const regimentPatchRes = await settingsRegimentPatch(
      makeJsonRequest("http://localhost/api/configuracoes/regiment", "PATCH", {
        councilorsCount: 11,
        sessionDayOfWeek: 4,
        sessionStartTime: "18:30",
        plenaryLatitude: -6.12345,
        plenaryLongitude: -42.54321,
        plenaryRadiusMeters: 250,
        plenaryWifiCidrs: ["192.168.50.0/24"],
        qrRotationSeconds: 45,
      })
    );
    expect(regimentPatchRes.status).toBe(200);
    const regimentPatchBody = await regimentPatchRes.json();
    expect(regimentPatchBody.regimentConfig.councilorsCount).toBe(11);
    expect(regimentPatchBody.regimentConfig.sessionStartTime).toBe("18:30");
    expect(regimentPatchBody.regimentConfig.plenaryRadiusMeters).toBe(250);
    expect(regimentPatchBody.regimentConfig.qrRotationSeconds).toBe(45);

    // 4. Bloqueio 403 ao tentar criar usuário SUPER_ADMIN
    const createSuperRes = await settingsUsersPost(
      makeJsonRequest("http://localhost/api/configuracoes/users", "POST", {
        name: "Tentativa Escalacao",
        email: "escalacao@cidadenova-qa.pi.gov.br",
        password: USER_PASS_PLAIN,
        role: "SUPER_ADMIN",
      })
    );
    expect(createSuperRes.status).toBe(403);

    // 5. Criação válida de dois vereadores e um servidor
    const createUser1Res = await settingsUsersPost(
      makeJsonRequest("http://localhost/api/configuracoes/users", "POST", {
        name: "Vereador Um QA",
        email: "vereador1@cidadenova-qa.pi.gov.br",
        password: USER_PASS_PLAIN,
        role: "PRESIDENT",
      })
    );
    expect(createUser1Res.status).toBe(201);
    const user1Body = await createUser1Res.json();
    assertNoSecretsInPayload(user1Body, [USER_PASS_PLAIN]);

    const createUser2Res = await settingsUsersPost(
      makeJsonRequest("http://localhost/api/configuracoes/users", "POST", {
        name: "Vereador Dois QA",
        email: "vereador2@cidadenova-qa.pi.gov.br",
        password: USER_PASS_PLAIN,
        role: "COUNCILOR",
      })
    );
    expect(createUser2Res.status).toBe(201);
    const user2Body = await createUser2Res.json();
    assertNoSecretsInPayload(user2Body, [USER_PASS_PLAIN]);

    const createSecRes = await settingsUsersPost(
      makeJsonRequest("http://localhost/api/configuracoes/users", "POST", {
        name: "Secretária QA",
        email: "secretaria@cidadenova-qa.pi.gov.br",
        password: USER_PASS_PLAIN,
        role: "LEGISLATIVE_SECRETARY",
      })
    );
    expect(createSecRes.status).toBe(201);
    const secBody = await createSecRes.json();

    const listUsersRes = await settingsUsersGet();
    expect(listUsersRes.status).toBe(200);
    const listUsersBody = await listUsersRes.json();
    assertNoSecretsInPayload(listUsersBody, [ADMIN_PASS_PLAIN, USER_PASS_PLAIN]);

    // 6. Bloqueios em PATCH /api/configuracoes/users/[id]
    // 6a. Auto-desativação -> 400
    const selfDeactivateRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${provisionedAdmin.id}`,
        "PATCH",
        { isActive: false }
      ),
      { params: Promise.resolve({ id: provisionedAdmin.id }) }
    );
    expect(selfDeactivateRes.status).toBe(400);

    // 6b. Auto-alteração de perfil -> 400
    const selfRoleRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${provisionedAdmin.id}`,
        "PATCH",
        { role: "COUNCILOR" }
      ),
      { params: Promise.resolve({ id: provisionedAdmin.id }) }
    );
    expect(selfRoleRes.status).toBe(400);

    // 6c. Promover outro usuário para SUPER_ADMIN -> 403
    const promoteSuperRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${secBody.user.id}`,
        "PATCH",
        { role: "SUPER_ADMIN" }
      ),
      { params: Promise.resolve({ id: secBody.user.id }) }
    );
    expect(promoteSuperRes.status).toBe(403);

    // 6d. Editar um SUPER_ADMIN existente -> 403
    const editSuperRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${hostSuperAdminInProvisionedId}`,
        "PATCH",
        { name: "Alterado Indevidamente" }
      ),
      { params: Promise.resolve({ id: hostSuperAdminInProvisionedId }) }
    );
    expect(editSuperRes.status).toBe(403);

    // 6e. Tentar modificar usuário de outra Câmara -> 404
    const crossTenantUserRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${otherChamberUserId}`,
        "PATCH",
        { name: "Vazamento Cross-Tenant" }
      ),
      { params: Promise.resolve({ id: otherChamberUserId }) }
    );
    expect([403, 404]).toContain(crossTenantUserRes.status);

    // 6f. Trocar senha ou desativar outro usuário revoga imediatamente suas UserSessions ativas
    const secSession1 = await createUserSession({
      payload: {
        userId: secBody.user.id,
        chamberId: provisionedChamberId,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
        chamberCustomDomain: null,
        role: "LEGISLATIVE_SECRETARY",
        name: secBody.user.name,
        email: secBody.user.email,
        councilorId: null,
      },
    });
    expect(await verifyActiveSessionToken(secSession1.token)).not.toBeNull();

    const resetPassRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${secBody.user.id}`,
        "PATCH",
        { newPassword: USER_NEW_PASS_PLAIN }
      ),
      { params: Promise.resolve({ id: secBody.user.id }) }
    );
    expect(resetPassRes.status).toBe(200);
    const resetPassBody = await resetPassRes.json();
    assertNoSecretsInPayload(resetPassBody, [USER_NEW_PASS_PLAIN]);
    expect(resetPassBody.revokedSessionsCount).toBe(1);
    expect(await verifyActiveSessionToken(secSession1.token)).toBeNull();

    // Cria nova sessão e testa desativação imediata
    const secSession2 = await createUserSession({
      payload: {
        userId: secBody.user.id,
        chamberId: provisionedChamberId,
        chamberSlug: PROVISIONED_CHAMBER_SLUG,
        chamberCustomDomain: null,
        role: "LEGISLATIVE_SECRETARY",
        name: secBody.user.name,
        email: secBody.user.email,
        councilorId: null,
      },
    });

    const deactivateUserRes = await settingsUserPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/users/${secBody.user.id}`,
        "PATCH",
        { isActive: false }
      ),
      { params: Promise.resolve({ id: secBody.user.id }) }
    );
    expect(deactivateUserRes.status).toBe(200);
    const deactivateBody = await deactivateUserRes.json();
    expect(deactivateBody.user.isActive).toBe(false);
    expect(deactivateBody.revokedSessionsCount).toBe(1);
    expect(await verifyActiveSessionToken(secSession2.token)).toBeNull();

    // 7. Vereadores & Mesa Diretora (/api/configuracoes/councilors*)
    // 7a. Cria Presidente com votingPin hasheado
    const createPresCouncilorRes = await settingsCouncilorsPost(
      makeJsonRequest("http://localhost/api/configuracoes/councilors", "POST", {
        userId: user1Body.user.id,
        parliamentaryName: "Ver. Presidente QA",
        party: "PSD",
        boardRole: "PRESIDENT",
        isPartyLeader: false,
        legislature: "2025-2028",
        biography: "Atuação legislativa QA",
        votingPin: PIN_INITIAL_PLAIN,
      })
    );
    expect(createPresCouncilorRes.status).toBe(201);
    const presCouncilorBody = await createPresCouncilorRes.json();
    assertNoSecretsInPayload(presCouncilorBody, [PIN_INITIAL_PLAIN]);
    expect(presCouncilorBody.councilor.boardRole).toBe("PRESIDENT");

    // Verifica que pinHash foi salvo como hash bcrypt no banco
    const user1Db = await prisma.user.findUniqueOrThrow({
      where: { id: user1Body.user.id },
      select: { pinHash: true },
    });
    expect(user1Db.pinHash).not.toBeNull();
    expect(user1Db.pinHash).not.toBe(PIN_INITIAL_PLAIN);
    expect(await verifyPassword(PIN_INITIAL_PLAIN, user1Db.pinHash!)).toBe(true);

    // 7b. POST com segundo vereador ativo PRESIDENT -> 409
    const duplicatePresPostRes = await settingsCouncilorsPost(
      makeJsonRequest("http://localhost/api/configuracoes/councilors", "POST", {
        userId: user2Body.user.id,
        parliamentaryName: "Ver. Segundo QA",
        party: "PT",
        boardRole: "PRESIDENT",
        isPartyLeader: true,
        legislature: "2025-2028",
        votingPin: "",
      })
    );
    expect(duplicatePresPostRes.status).toBe(409);

    // 7c. POST como NONE com votingPin: "" (no-op sem erro)
    const createCouncilor2Res = await settingsCouncilorsPost(
      makeJsonRequest("http://localhost/api/configuracoes/councilors", "POST", {
        userId: user2Body.user.id,
        parliamentaryName: "Ver. Segundo QA",
        party: "PT",
        boardRole: "NONE",
        isPartyLeader: true,
        legislature: "2025-2028",
        votingPin: "",
      })
    );
    expect(createCouncilor2Res.status).toBe(201);
    const councilor2Body = await createCouncilor2Res.json();
    assertNoSecretsInPayload(councilor2Body, [PIN_INITIAL_PLAIN]);
    const user2DbBefore = await prisma.user.findUniqueOrThrow({
      where: { id: user2Body.user.id },
      select: { pinHash: true },
    });
    expect(user2DbBefore.pinHash).toBeNull();

    // 7d. PATCH tentando promover segundo vereador ativo para PRESIDENT -> 409
    const duplicatePresPatchRes = await settingsCouncilorPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/councilors/${councilor2Body.councilor.id}`,
        "PATCH",
        { boardRole: "PRESIDENT" }
      ),
      { params: Promise.resolve({ id: councilor2Body.councilor.id }) }
    );
    expect(duplicatePresPatchRes.status).toBe(409);

    // 7e. PATCH com votingPin: "" é no-op e com novo PIN atualiza hash
    const noopPinPatchRes = await settingsCouncilorPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/councilors/${presCouncilorBody.councilor.id}`,
        "PATCH",
        { party: "MDB", votingPin: "" }
      ),
      { params: Promise.resolve({ id: presCouncilorBody.councilor.id }) }
    );
    expect(noopPinPatchRes.status).toBe(200);
    const user1DbAfterNoop = await prisma.user.findUniqueOrThrow({
      where: { id: user1Body.user.id },
      select: { pinHash: true },
    });
    expect(await verifyPassword(PIN_INITIAL_PLAIN, user1DbAfterNoop.pinHash!)).toBe(
      true
    );

    const updatePinPatchRes = await settingsCouncilorPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/councilors/${councilor2Body.councilor.id}`,
        "PATCH",
        { votingPin: PIN_UPDATED_PLAIN }
      ),
      { params: Promise.resolve({ id: councilor2Body.councilor.id }) }
    );
    expect(updatePinPatchRes.status).toBe(200);
    const user2DbAfter = await prisma.user.findUniqueOrThrow({
      where: { id: user2Body.user.id },
      select: { pinHash: true },
    });
    expect(await verifyPassword(PIN_UPDATED_PLAIN, user2DbAfter.pinHash!)).toBe(
      true
    );

    // 7f. Tentativa de editar vereador de outra Câmara -> 404/403
    const crossTenantCouncilorRes = await settingsCouncilorPatch(
      makeJsonRequest(
        `http://localhost/api/configuracoes/councilors/${otherChamberCouncilorId}`,
        "PATCH",
        { party: "PL" }
      ),
      { params: Promise.resolve({ id: otherChamberCouncilorId }) }
    );
    expect([403, 404]).toContain(crossTenantCouncilorRes.status);

    // GET /api/configuracoes/councilors isolado
    const listCouncilorsRes = await settingsCouncilorsGet();
    expect(listCouncilorsRes.status).toBe(200);
    const listCouncilorsBody = await listCouncilorsRes.json();
    assertNoSecretsInPayload(listCouncilorsBody, [
      PIN_INITIAL_PLAIN,
      PIN_UPDATED_PLAIN,
    ]);
    expect(listCouncilorsBody.councilors).toHaveLength(2);

    // 8. Verifica que nenhum AuditLog das Câmaras de teste vazou passwordHash, pinHash ou segredos em texto puro
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        chamberId: { in: [hostChamberId, provisionedChamberId] },
      },
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(7);
    assertNoSecretsInPayload(auditLogs, [
      ADMIN_PASS_PLAIN,
      USER_PASS_PLAIN,
      USER_NEW_PASS_PLAIN,
      PIN_INITIAL_PLAIN,
      PIN_UPDATED_PLAIN,
    ]);
  });
});

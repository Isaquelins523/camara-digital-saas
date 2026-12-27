import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { resolveChamberForRequest } from "@/lib/tenant";
import {
  createUserSession,
  hashPassword,
  revokeUserSession,
  verifyActiveSessionToken,
} from "@/lib/auth";
import { POST as loginPost } from "@/app/api/auth/login/route";

const TEST_CHAMBER_SLUG = "tanque-pi-test";
const TEST_CHAMBER_DOMAIN = "camaratanque-test.pi.gov.br";
const TWO_LABEL_CHAMBER_SLUG = "tanque-org-test";
const TWO_LABEL_CHAMBER_DOMAIN = "camaratanque-test.org";
const WWW_CHAMBER_SLUG = "tanque-www-test";
const WWW_CHAMBER_DOMAIN = "www.camaratanque-www-test.pi.gov.br";
const INACTIVE_CHAMBER_SLUG = "inativa-pi-test";

describe("Integração Multi-Tenant SaaS & Revogação Real de Sessões (PostgreSQL)", () => {
  let secondChamberId = "";
  let twoLabelChamberId = "";
  let wwwChamberId = "";
  let inactiveChamberId = "";
  let secondUserId = "";

  beforeAll(async () => {
    // Limpa sobras de execuções anteriores interrompidas
    await prisma.chamber.deleteMany({
      where: {
        slug: {
          in: [
            TEST_CHAMBER_SLUG,
            TWO_LABEL_CHAMBER_SLUG,
            WWW_CHAMBER_SLUG,
            INACTIVE_CHAMBER_SLUG,
          ],
        },
      },
    });

    const secondChamber = await prisma.chamber.create({
      data: {
        slug: TEST_CHAMBER_SLUG,
        customDomain: TEST_CHAMBER_DOMAIN,
        name: "Câmara Municipal de Tanque do Piauí (Teste)",
        officialName: "Poder Legislativo de Tanque do Piauí - PI",
        cnpj: "99.999.999/0001-99",
        municipality: "Tanque do Piauí",
        state: "PI",
        address: "Centro, Tanque do Piauí - PI",
        phone: "(89) 3432-0000",
        email: "contato@camaratanque-test.pi.gov.br",
        dpoName: "DPO Teste",
        dpoEmail: "dpo@camaratanque-test.pi.gov.br",
        isActive: true,
      },
    });
    secondChamberId = secondChamber.id;

    const twoLabelChamber = await prisma.chamber.create({
      data: {
        slug: TWO_LABEL_CHAMBER_SLUG,
        customDomain: TWO_LABEL_CHAMBER_DOMAIN,
        name: "Câmara Teste 2 Rótulos",
        officialName: "Poder Legislativo 2 Rótulos",
        cnpj: "77.777.777/0001-77",
        municipality: "Tanque Org",
        state: "PI",
        address: "Centro",
        phone: "(89) 3432-0001",
        email: "contato@camaratanque-test.org",
        dpoName: "DPO 2 Rótulos",
        dpoEmail: "dpo@camaratanque-test.org",
        isActive: true,
      },
    });
    twoLabelChamberId = twoLabelChamber.id;

    const wwwChamber = await prisma.chamber.create({
      data: {
        slug: WWW_CHAMBER_SLUG,
        customDomain: WWW_CHAMBER_DOMAIN,
        name: "Câmara Teste WWW",
        officialName: "Poder Legislativo WWW",
        cnpj: "66.666.666/0001-66",
        municipality: "Tanque WWW",
        state: "PI",
        address: "Centro",
        phone: "(89) 3432-0002",
        email: "contato@www.camaratanque-www-test.pi.gov.br",
        dpoName: "DPO WWW",
        dpoEmail: "dpo@www.camaratanque-www-test.pi.gov.br",
        isActive: true,
      },
    });
    wwwChamberId = wwwChamber.id;

    const inactiveChamber = await prisma.chamber.create({
      data: {
        slug: INACTIVE_CHAMBER_SLUG,
        name: "Câmara Inativa Teste",
        officialName: "Câmara Inativa",
        cnpj: "88.888.888/0001-88",
        municipality: "Inativa",
        state: "PI",
        address: "Centro",
        phone: "(86) 0000-0000",
        email: "inativa@teste.gov.br",
        dpoName: "DPO Inativa",
        dpoEmail: "dpo@inativa.gov.br",
        isActive: false,
      },
    });
    inactiveChamberId = inactiveChamber.id;

    const passwordHash = await hashPassword("SenhaTeste@2026");
    const user = await prisma.user.create({
      data: {
        chamberId: secondChamberId,
        email: "presidente@camaratanque-test.pi.gov.br",
        name: "Presidente Teste Tanque",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });
    secondUserId = user.id;

    await prisma.user.create({
      data: {
        chamberId: twoLabelChamberId,
        email: "presidente@camaratanque-test.org",
        name: "Presidente 2 Rótulos",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        chamberId: wwwChamberId,
        email: "presidente@camaratanque-www-test.pi.gov.br",
        name: "Presidente WWW",
        passwordHash,
        role: "PRESIDENT",
        isActive: true,
      },
    });

    await prisma.proposition.create({
      data: {
        chamberId: secondChamberId,
        protocolNumber: "TANQUE-2026-0001",
        number: 1,
        year: 2026,
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorName: "Presidente Teste Tanque",
        summary: "Projeto exclusivo da Câmara de Tanque do Piauí (isolamento SaaS).",
        fullText: "Texto exclusivo da Câmara B.",
      },
    });
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: {
        id: {
          in: [secondChamberId, twoLabelChamberId, wwwChamberId, inactiveChamberId].filter(
            Boolean
          ),
        },
      },
    });
    await prisma.$disconnect();
  });

  it("resolve corretamente Câmara por subdomínio e customDomain (inclusive 2 rótulos e www.) sem jamais vazar dados para tenant desconhecido ou inativo", async () => {
    const bySubdomain = await resolveChamberForRequest({
      hostHeader: `${TEST_CHAMBER_SLUG}.camaradigital.gov.br`,
    });
    expect(bySubdomain?.id).toBe(secondChamberId);

    const byCustomDomain = await resolveChamberForRequest({
      hostHeader: TEST_CHAMBER_DOMAIN,
    });
    expect(byCustomDomain?.id).toBe(secondChamberId);

    // customDomain de 2 rótulos e com prefixo www. devem resolver corretamente
    const byTwoLabelDomain = await resolveChamberForRequest({
      hostHeader: TWO_LABEL_CHAMBER_DOMAIN,
    });
    expect(byTwoLabelDomain?.id).toBe(twoLabelChamberId);

    const byTwoLabelFqdn = await resolveChamberForRequest({
      hostHeader: `${TWO_LABEL_CHAMBER_DOMAIN}.`,
    });
    expect(byTwoLabelFqdn?.id).toBe(twoLabelChamberId);

    const byWwwDomain = await resolveChamberForRequest({
      hostHeader: WWW_CHAMBER_DOMAIN,
    });
    expect(byWwwDomain?.id).toBe(wwwChamberId);

    // Domínio externo desconhecido de 2 rótulos, FQDN com ponto final, rótulo vazio ou www. NÃO podem cair em angical-pi!
    const unknownTwoLabel = await resolveChamberForRequest({
      hostHeader: "unknownchamber.org",
    });
    expect(unknownTwoLabel).toBeNull();

    const trailingDotBypass = await resolveChamberForRequest({
      hostHeader: "angical-pi.org.",
    });
    expect(trailingDotBypass).toBeNull();

    const doubleDotBypass = await resolveChamberForRequest({
      hostHeader: "angical-pi..org",
    });
    expect(doubleDotBypass).toBeNull();

    const unknownWww = await resolveChamberForRequest({
      hostHeader: "www.unknownchamber.pi.gov.br",
    });
    expect(unknownWww).toBeNull();

    // Subdomínio desconhecido NÃO pode cair silenciosamente em angical-pi!
    const unknownSubdomain = await resolveChamberForRequest({
      hostHeader: "camara-fantasma.camaradigital.gov.br",
    });
    expect(unknownSubdomain).toBeNull();

    const unknownQuery = await resolveChamberForRequest({
      explicitSlug: "camara-fantasma",
      source: "query",
    });
    expect(unknownQuery).toBeNull();

    const emptyQuery = await resolveChamberForRequest({
      explicitSlug: "",
      source: "query",
    });
    expect(emptyQuery).toBeNull();

    // Câmara inativa NÃO pode cair em angical-pi!
    const inactive = await resolveChamberForRequest({
      explicitSlug: INACTIVE_CHAMBER_SLUG,
      source: "query",
    });
    expect(inactive).toBeNull();

    // Localhost continua resolvendo para a Câmara padrão (angical-pi)
    const localDefault = await resolveChamberForRequest({
      hostHeader: "localhost:3000",
    });
    expect(localDefault?.slug).toBe("angical-pi");
  });

  it("POST /api/auth/login impede override via chamberSlug em domínios externos e autentica customDomain de 2 rótulos e www.", async () => {
    // 1. Domínio externo desconhecido com tentativa de override chamberSlug: "angical-pi" -> 404
    const reqUnknown = new NextRequest("https://unknownchamber.org/api/auth/login", {
      method: "POST",
      headers: {
        host: "unknownchamber.org",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "presidente@camaraangical.pi.gov.br",
        password: "Camara@2026",
        chamberSlug: "angical-pi",
      }),
    });
    const resUnknown = await loginPost(reqUnknown);
    expect(resUnknown.status).toBe(404);

    // 1b. x-forwarded-host malformado (",") em domínio externo também deve falhar fechado com 404
    const reqMalformedXfh = new NextRequest("https://unknownchamber.org/api/auth/login", {
      method: "POST",
      headers: {
        host: "unknownchamber.org",
        "x-forwarded-host": ",",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "presidente@camaraangical.pi.gov.br",
        password: "Camara@2026",
        chamberSlug: "angical-pi",
      }),
    });
    const resMalformedXfh = await loginPost(reqMalformedXfh);
    expect(resMalformedXfh.status).toBe(404);

    // 1c. chamberSlug composto apenas por espaços deve retornar 400 (nunca cair silenciosamente em angical-pi)
    const reqBlankSlug = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "presidente@camaraangical.pi.gov.br",
        password: "Camara@2026",
        chamberSlug: "   ",
      }),
    });
    const resBlankSlug = await loginPost(reqBlankSlug);
    expect(resBlankSlug.status).toBe(400);

    // 2. customDomain de 2 rótulos ignora chamberSlug do body e autentica na Câmara do host
    const reqTwoLabel = new NextRequest(`https://${TWO_LABEL_CHAMBER_DOMAIN}/api/auth/login`, {
      method: "POST",
      headers: {
        host: TWO_LABEL_CHAMBER_DOMAIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "presidente@camaratanque-test.org",
        password: "SenhaTeste@2026",
        chamberSlug: "angical-pi",
      }),
    });
    const resTwoLabel = await loginPost(reqTwoLabel);
    expect(resTwoLabel.status).toBe(200);
    const bodyTwoLabel = await resTwoLabel.json();
    expect(bodyTwoLabel.user.chamberId).toBe(twoLabelChamberId);
    expect(bodyTwoLabel.user.chamberSlug).toBe(TWO_LABEL_CHAMBER_SLUG);

    // 3. customDomain com www. autentica corretamente na Câmara do host
    const reqWww = new NextRequest(`https://${WWW_CHAMBER_DOMAIN}/api/auth/login`, {
      method: "POST",
      headers: {
        host: WWW_CHAMBER_DOMAIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "presidente@camaratanque-www-test.pi.gov.br",
        password: "SenhaTeste@2026",
      }),
    });
    const resWww = await loginPost(reqWww);
    expect(resWww.status).toBe(200);
    const bodyWww = await resWww.json();
    expect(bodyWww.user.chamberId).toBe(wwwChamberId);
    expect(bodyWww.user.chamberSlug).toBe(WWW_CHAMBER_SLUG);
  });

  it("garante isolamento estrito de dados entre Câmara A (Angical) e Câmara B (Tanque)", async () => {
    const angical = await prisma.chamber.findUniqueOrThrow({ where: { slug: "angical-pi" } });

    const [angicalProps, tanqueProps] = await Promise.all([
      prisma.proposition.findMany({ where: { chamberId: angical.id } }),
      prisma.proposition.findMany({ where: { chamberId: secondChamberId } }),
    ]);

    expect(angicalProps.some((p) => p.protocolNumber === "TANQUE-2026-0001")).toBe(false);
    expect(tanqueProps.map((p) => p.protocolNumber)).toEqual(["TANQUE-2026-0001"]);
  });

  it("persiste UserSession, bloqueia replay imediato após revogação e bloqueia usuário desativado", async () => {
    const { token, sessionId } = await createUserSession({
      payload: {
        userId: secondUserId,
        chamberId: secondChamberId,
        chamberSlug: TEST_CHAMBER_SLUG,
        chamberCustomDomain: TEST_CHAMBER_DOMAIN,
        role: "PRESIDENT",
        name: "Presidente Teste Tanque",
        email: "presidente@camaratanque-test.pi.gov.br",
        councilorId: null,
      },
      ipAddress: "192.168.10.20",
      userAgent: "vitest-agent",
    });

    // Sessão ativa válida
    const active = await verifyActiveSessionToken(token);
    expect(active).not.toBeNull();
    expect(active?.sid).toBe(sessionId);
    expect(active?.chamberId).toBe(secondChamberId);

    // Desativar usuário bloqueia imediatamente o token ainda não revogado
    await prisma.user.update({ where: { id: secondUserId }, data: { isActive: false } });
    const blockedInactiveUser = await verifyActiveSessionToken(token);
    expect(blockedInactiveUser).toBeNull();

    // Reativa usuário -> volta a funcionar antes da revogação
    await prisma.user.update({ where: { id: secondUserId }, data: { isActive: true } });
    const reactivated = await verifyActiveSessionToken(token);
    expect(reactivated?.userId).toBe(secondUserId);

    // Revogar sessão (logout) bloqueia imediatamente qualquer replay do cookie JWT
    await revokeUserSession(sessionId, token);
    const afterLogout = await verifyActiveSessionToken(token);
    expect(afterLogout).toBeNull();
  });
});

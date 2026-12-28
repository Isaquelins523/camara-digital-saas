import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  calculateCommitteeDeadline,
  calculateVotingOutcome,
  canCouncilorJoinCommittee,
  canPresidentVote,
  evaluateAgendaLock,
  getAbsoluteMajorityMin,
  getOpeningQuorumMin,
  getTwoThirdsMin,
  haversineDistanceMeters,
  isIpInAllowedCidrs,
} from "@/lib/regiment";
import { canAccessPath, getRequiredRolesForPath, hasPermission } from "@/lib/rbac";
import { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken } from "@/lib/jwt";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
  doesSessionMatchHostTenant,
  extractClientIp,
  isValidChamberSlug,
  resolveChamberSlugFromHost,
  resolveTenantFromHost,
} from "@/lib/tenant";
import { normalizeHostHeader } from "@/lib/tenant-edge";
import { middleware } from "@/middleware";
import { formatCurrencyBRL, formatSessionDayOfWeek, maskCpf, normalizeSearchText } from "@/lib/format";

const ANGICAL_CONFIG = {
  councilorsCount: 9,
  maxCommitteesPerCouncilor: 2,
  presidentCanJoinCommittee: false,
  committeeDeadlineOrdinaryDays: 10,
  committeeDeadlineUrgencyDays: 5,
  committeeDeadlineSpecialDays: 20,
  quorumOpeningNumerator: 1,
  quorumOpeningDenominator: 3,
  plenaryLatitude: -5.8266,
  plenaryLongitude: -42.7397,
  plenaryRadiusMeters: 150,
  plenaryWifiCidrs: ["192.168.10.0/24", "127.0.0.1/32", "::1/128"],
};

describe("Regras Regimentais — Angical do Piauí-PI (Configurável Multi-Câmara)", () => {
  it("impede o Presidente de integrar Comissão Permanente, CPI ou Processante (RI Art. 40 §2º)", () => {
    const res = canCouncilorJoinCommittee({
      config: ANGICAL_CONFIG,
      boardRole: "PRESIDENT",
      committeeType: "PERMANENT",
      activePermanentCommitteeCount: 0,
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain("Art. 40");
  });

  it("limita vereador a no máximo 2 Comissões Permanentes (RI Art. 44 §2º)", () => {
    const allowed2 = canCouncilorJoinCommittee({
      config: ANGICAL_CONFIG,
      boardRole: "NONE",
      committeeType: "PERMANENT",
      activePermanentCommitteeCount: 1,
    });
    expect(allowed2.allowed).toBe(true);

    const blocked3 = canCouncilorJoinCommittee({
      config: ANGICAL_CONFIG,
      boardRole: "NONE",
      committeeType: "PERMANENT",
      activePermanentCommitteeCount: 2,
    });
    expect(blocked3.allowed).toBe(false);
  });

  it("calcula prazos legais de comissões (10d ordinário, 5d urgência, 20d orçamento/contas)", () => {
    const base = new Date("2026-04-01T12:00:00Z");

    const ordinary = calculateCommitteeDeadline({
      config: ANGICAL_CONFIG,
      regime: "ORDINARY",
      fromDate: base,
    });
    expect(ordinary.toISOString().slice(0, 10)).toBe("2026-04-11");

    const urgency = calculateCommitteeDeadline({
      config: ANGICAL_CONFIG,
      regime: "URGENCY_SIMPLE",
      fromDate: base,
    });
    expect(urgency.toISOString().slice(0, 10)).toBe("2026-04-06");

    const special = calculateCommitteeDeadline({
      config: ANGICAL_CONFIG,
      regime: "ORDINARY",
      isSpecialMatter: true,
      fromDate: base,
    });
    expect(special.toISOString().slice(0, 10)).toBe("2026-04-21");
  });

  it("aplica Trava Regimental de Pauta (RI Art. 111 §2º) e arquivamento CLJRF (Art. 57 §1º)", () => {
    const blocked = evaluateAgendaLock({
      requiresCommitteeOpinion: true,
      agendaLockBypassed: false,
      reviews: [
        { committeeCode: "CLJRF", status: "CONCLUDED", opinionResult: "FAVORABLE" },
        { committeeCode: "CFO", status: "IN_ANALYSIS", opinionResult: null },
      ],
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.pendingCommittees).toEqual(["CFO"]);

    const archived = evaluateAgendaLock({
      requiresCommitteeOpinion: true,
      agendaLockBypassed: true,
      reviews: [
        {
          committeeCode: "CLJRF",
          status: "CONCLUDED",
          opinionResult: "UNCONSTITUTIONAL_UNANIMOUS",
        },
      ],
    });
    expect(archived.allowed).toBe(false);
    expect(archived.archivedUnconstitutional).toBe(true);

    const indicacaoAllowed = evaluateAgendaLock({
      requiresCommitteeOpinion: false,
      agendaLockBypassed: false,
      reviews: [],
    });
    expect(indicacaoAllowed.allowed).toBe(true);

    const concludedAllowed = evaluateAgendaLock({
      requiresCommitteeOpinion: true,
      agendaLockBypassed: false,
      reviews: [
        { committeeCode: "CLJRF", status: "CONCLUDED", opinionResult: "FAVORABLE" },
        { committeeCode: "CFO", status: "CONCLUDED", opinionResult: "FAVORABLE" },
      ],
    });
    expect(concludedAllowed.allowed).toBe(true);

    // Multi-Câmara: comissão de justiça chamada "CCJ" (isMandatoryFirst: true) também arquiva
    const otherChamberArchived = evaluateAgendaLock({
      requiresCommitteeOpinion: true,
      agendaLockBypassed: false,
      propositionType: "PL_LEGISLATIVE",
      reviews: [
        {
          committeeCode: "CCJ",
          isMandatoryFirst: true,
          status: "CONCLUDED",
          opinionResult: "UNCONSTITUTIONAL_UNANIMOUS",
        },
      ],
    });
    expect(otherChamberArchived.allowed).toBe(false);
    expect(otherChamberArchived.archivedUnconstitutional).toBe(true);

    // RI Art. 57 §1º: exceção explícita para VETO (parecer contrário unânime não arquiva veto)
    const vetoNotArchived = evaluateAgendaLock({
      requiresCommitteeOpinion: true,
      agendaLockBypassed: false,
      propositionType: "VETO",
      reviews: [
        {
          committeeCode: "CLJRF",
          isMandatoryFirst: true,
          status: "CONCLUDED",
          opinionResult: "UNCONSTITUTIONAL_UNANIMOUS",
        },
      ],
    });
    expect(vetoNotArchived.allowed).toBe(true);
    expect(vetoNotArchived.archivedUnconstitutional).toBe(false);
  });

  it("calcula quóruns dinamicamente para 9 vereadores (Angical) e 11 vereadores (outra Câmara)", () => {
    expect(getOpeningQuorumMin(ANGICAL_CONFIG)).toBe(3);
    expect(getAbsoluteMajorityMin(9)).toBe(5);
    expect(getTwoThirdsMin(9)).toBe(6);

    // Outra Câmara SaaS com 11 vereadores (prova ausência de hardcoding)
    expect(getOpeningQuorumMin({ ...ANGICAL_CONFIG, councilorsCount: 11 })).toBe(4);
    expect(getAbsoluteMajorityMin(11)).toBe(6);
    expect(getTwoThirdsMin(11)).toBe(8);

    // Sem quórum de deliberação (< 5/9)
    const noQuorum = calculateVotingOutcome({
      councilorsCount: 9,
      quorumType: "SIMPLE_MAJORITY",
      presentCount: 4,
      yesCount: 4,
      noCount: 0,
    });
    expect(noQuorum.result).toBe("NO_QUORUM");

    // Maioria simples empatada -> TIED (libera voto de minerva do Presidente)
    const tied = calculateVotingOutcome({
      councilorsCount: 9,
      quorumType: "SIMPLE_MAJORITY",
      presentCount: 8,
      yesCount: 4,
      noCount: 4,
    });
    expect(tied.result).toBe("TIED");

    // Dois terços exige 6/9
    const twoThirdsFail = calculateVotingOutcome({
      councilorsCount: 9,
      quorumType: "TWO_THIRDS",
      presentCount: 8,
      yesCount: 5,
      noCount: 3,
    });
    expect(twoThirdsFail.result).toBe("REJECTED");

    const twoThirdsPass = calculateVotingOutcome({
      councilorsCount: 9,
      quorumType: "TWO_THIRDS",
      presentCount: 8,
      yesCount: 6,
      noCount: 2,
    });
    expect(twoThirdsPass.result).toBe("APPROVED");
  });

  it("respeita a regra do voto do Presidente (RI Art. 33)", () => {
    expect(canPresidentVote({ quorumType: "SIMPLE_MAJORITY" })).toBe(false);
    expect(canPresidentVote({ quorumType: "SIMPLE_MAJORITY", isTie: true })).toBe(true);
    expect(canPresidentVote({ quorumType: "ABSOLUTE_MAJORITY" })).toBe(true);
    expect(canPresidentVote({ quorumType: "TWO_THIRDS" })).toBe(true);
    expect(canPresidentVote({ quorumType: "SIMPLE_MAJORITY", isBoardElection: true })).toBe(true);
  });

  it("valida geofencing GPS e CIDR da rede Wi-Fi do Plenário", () => {
    const inside = haversineDistanceMeters(-5.8266, -42.7397, -5.8267, -42.7398);
    expect(inside).toBeLessThan(30);

    const outside = haversineDistanceMeters(-5.8266, -42.7397, -5.092, -42.8038); // Teresina
    expect(outside).toBeGreaterThan(50000);

    expect(isIpInAllowedCidrs("192.168.10.42", ANGICAL_CONFIG.plenaryWifiCidrs)).toBe(true);
    expect(isIpInAllowedCidrs("::ffff:192.168.10.99", ANGICAL_CONFIG.plenaryWifiCidrs)).toBe(true);
    expect(isIpInAllowedCidrs("::1", ANGICAL_CONFIG.plenaryWifiCidrs)).toBe(true);
    expect(isIpInAllowedCidrs("192.168.11.42", ANGICAL_CONFIG.plenaryWifiCidrs)).toBe(false);
    expect(isIpInAllowedCidrs("200.150.10.1", ANGICAL_CONFIG.plenaryWifiCidrs)).toBe(false);
  });
});

describe("RBAC, Autenticação JWT, Multi-Tenant e Formatação LGPD", () => {
  it("mantém Portal da Transparência público sem login (PNTP 1.1) e protege áreas internas", () => {
    expect(getRequiredRolesForPath("/transparencia")).toBeNull();
    expect(getRequiredRolesForPath("/transparencia/despesas")).toBeNull();
    expect(getRequiredRolesForPath("/painel-tv")).toBeNull();

    expect(canAccessPath("COUNCILOR", "/vereador")).toBe(true);
    expect(canAccessPath("COUNCILOR", "/patrimonio")).toBe(false);
    expect(canAccessPath("ASSET_FLEET_MANAGER", "/patrimonio")).toBe(true);
    expect(canAccessPath("ASSET_FLEET_MANAGER", "/frota")).toBe(true);
    expect(canAccessPath("INTERNAL_CONTROL", "/admin")).toBe(true);

    expect(hasPermission("PRESIDENT", "legislative:dispatch")).toBe(true);
    expect(hasPermission("COUNCILOR", "legislative:dispatch")).toBe(false);
  });

  it("assina e valida sessão JWT e rejeita token adulterado", async () => {
    const token = await signSessionToken({
      userId: "user-1",
      chamberId: "chamber-1",
      chamberSlug: "angical-pi",
      role: "PRESIDENT",
      name: "Ver. Antônio Barbosa",
      email: "presidente@camaraangical.pi.gov.br",
      councilorId: "councilor-1",
    });

    const verified = await verifySessionToken(token);
    expect(verified?.chamberId).toBe("chamber-1");
    expect(verified?.role).toBe("PRESIDENT");

    const invalid = await verifySessionToken(`${token}tampered`);
    expect(invalid).toBeNull();
  });

  it("resolve tenant via x-forwarded-host e extrai IP real atrás do Caddy 2", () => {
    expect(resolveChamberSlugFromHost("angical-pi.camaradigital.gov.br")).toBe("angical-pi");
    expect(resolveChamberSlugFromHost("localhost:3000")).toBe("angical-pi");
    expect(resolveTenantFromHost("[::1]:3000").source).toBe("default");
    expect(resolveTenantFromHost("127.0.0.1:3000").source).toBe("default");
    expect(resolveTenantFromHost("192.168.10.5:3000").source).toBe("default");
    expect(resolveTenantFromHost("tanque-pi.camaradigital.gov.br")).toMatchObject({
      slug: "tanque-pi",
      source: "subdomain",
    });

    // Domínios externos de 2 rótulos ou www. NUNCA caem em source: "default"
    expect(resolveTenantFromHost("unknownchamber.org")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: "unknownchamber.org",
    });
    expect(resolveTenantFromHost("camaratanque.org")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: "camaratanque.org",
    });
    expect(resolveTenantFromHost("www.camaratanque.pi.gov.br")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: "www.camaratanque.pi.gov.br",
    });
    expect(resolveChamberSlugFromHost("unknownchamber.org")).toBeNull();
    expect(resolveChamberSlugFromHost("www.camaratanque.pi.gov.br")).toBeNull();

    // FQDN com ponto final, rótulo vazio e headers malformados não podem vazar para default/angical-pi
    expect(resolveTenantFromHost("angical-pi.org.")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: "angical-pi.org",
    });
    expect(resolveTenantFromHost("camaratanque.org.")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: "camaratanque.org",
    });
    expect(resolveTenantFromHost("angical-pi..org")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: null,
    });
    expect(resolveTenantFromHost("localhost.")).toEqual({
      slug: "angical-pi",
      source: "default",
      cleanHost: "localhost",
    });
    expect(resolveTenantFromHost(",")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: null,
    });
    expect(resolveTenantFromHost(":3000")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: null,
    });
    expect(resolveTenantFromHost("   ")).toEqual({
      slug: null,
      source: "custom_domain",
      cleanHost: null,
    });

    // IPv6 sem colchetes (vindo de x-chamber-host) deve ser preservado
    expect(normalizeHostHeader("::1")).toBe("::1");
    expect(normalizeHostHeader("2001:db8::1")).toBe("2001:db8::1");
    expect(resolveTenantFromHost("::1")).toEqual({
      slug: "angical-pi",
      source: "default",
      cleanHost: "::1",
    });

    expect(isValidChamberSlug("angical-pi")).toBe(true);
    expect(isValidChamberSlug("../etc/passwd")).toBe(false);

    const headers = new Headers({
      "x-forwarded-for": "192.168.10.55, 10.0.0.1",
      "x-real-ip": "10.0.0.2",
    });
    expect(extractClientIp(headers)).toBe("10.0.0.2");

    const xffOnlyHeaders = new Headers({
      "x-forwarded-for": "192.168.10.55, 10.0.0.1",
    });
    expect(extractClientIp(xffOnlyHeaders)).toBe("10.0.0.1");
  });

  it("respeita APP_BASE_DOMAIN explícito: só usa default no domínio raiz/www e isola domínios externos", () => {
    const prevBaseDomain = process.env.APP_BASE_DOMAIN;
    try {
      process.env.APP_BASE_DOMAIN = "camara.seudominio.com.br";

      expect(resolveTenantFromHost("camara.seudominio.com.br")).toEqual({
        slug: "angical-pi",
        source: "default",
        cleanHost: "camara.seudominio.com.br",
      });
      expect(resolveTenantFromHost("www.camara.seudominio.com.br")).toEqual({
        slug: "angical-pi",
        source: "default",
        cleanHost: "www.camara.seudominio.com.br",
      });
      expect(resolveTenantFromHost("tanque-pi.camara.seudominio.com.br")).toEqual({
        slug: "tanque-pi",
        source: "subdomain",
        cleanHost: "tanque-pi.camara.seudominio.com.br",
      });
      expect(resolveTenantFromHost("a.b.camara.seudominio.com.br")).toEqual({
        slug: null,
        source: "custom_domain",
        cleanHost: "a.b.camara.seudominio.com.br",
      });
      expect(resolveTenantFromHost("angical-pi.outrodominio.com.br")).toEqual({
        slug: null,
        source: "custom_domain",
        cleanHost: "angical-pi.outrodominio.com.br",
      });
      expect(resolveTenantFromHost("unknownchamber.org")).toEqual({
        slug: null,
        source: "custom_domain",
        cleanHost: "unknownchamber.org",
      });

      // APP_BASE_DOMAIN configurado com esquema/barra final ainda é normalizado corretamente
      process.env.APP_BASE_DOMAIN = "https://camara.seudominio.com.br/";
      expect(resolveTenantFromHost("camara.seudominio.com.br")).toEqual({
        slug: "angical-pi",
        source: "default",
        cleanHost: "camara.seudominio.com.br",
      });
      expect(resolveTenantFromHost("tanque-pi.camara.seudominio.com.br")).toEqual({
        slug: "tanque-pi",
        source: "subdomain",
        cleanHost: "tanque-pi.camara.seudominio.com.br",
      });
    } finally {
      if (prevBaseDomain === undefined) {
        delete process.env.APP_BASE_DOMAIN;
      } else {
        process.env.APP_BASE_DOMAIN = prevBaseDomain;
      }
    }
  });

  it("middleware aceita customDomain de 2 rótulos e www. sem loop e bloqueia sessões em domínios externos", async () => {
    const tanqueTwoLabelToken = await signSessionToken({
      userId: "u-tanque-2",
      chamberId: "c-tanque-2",
      chamberSlug: "tanque-pi",
      chamberCustomDomain: "camaratanque.org",
      role: "PRESIDENT",
      name: "Presidente Tanque",
      email: "presidente@camaratanque.org",
      councilorId: null,
    });

    const tanqueWwwToken = await signSessionToken({
      userId: "u-tanque-www",
      chamberId: "c-tanque-www",
      chamberSlug: "tanque-www",
      chamberCustomDomain: "www.camaratanque.pi.gov.br",
      role: "PRESIDENT",
      name: "Presidente Tanque WWW",
      email: "presidente@www.camaratanque.pi.gov.br",
      councilorId: null,
    });

    const angicalToken = await signSessionToken({
      userId: "u-angical",
      chamberId: "c-angical",
      chamberSlug: "angical-pi",
      chamberCustomDomain: null,
      role: "PRESIDENT",
      name: "Presidente Angical",
      email: "presidente@camaraangical.pi.gov.br",
      councilorId: null,
    });

    // 1. customDomain de 2 rótulos no /dashboard -> passa sem redirecionar (inclusive com ponto final FQDN)
    const req2Label = new NextRequest("https://camaratanque.org/dashboard", {
      headers: {
        host: "camaratanque.org",
        cookie: `${SESSION_COOKIE_NAME}=${tanqueTwoLabelToken}`,
      },
    });
    const res2Label = await middleware(req2Label);
    expect(res2Label.status).toBe(200);
    expect(res2Label.headers.get("location")).toBeNull();

    const req2LabelFqdn = new NextRequest("https://camaratanque.org/dashboard", {
      headers: {
        host: "camaratanque.org.",
        cookie: `${SESSION_COOKIE_NAME}=${tanqueTwoLabelToken}`,
      },
    });
    const res2LabelFqdn = await middleware(req2LabelFqdn);
    expect(res2LabelFqdn.status).toBe(200);
    expect(res2LabelFqdn.headers.get("location")).toBeNull();

    // 1b. x-forwarded-host malformado (",") falha fechado e NUNCA libera sessão de Angical
    const reqMalformedXfh = new NextRequest("https://unknownchamber.org/dashboard", {
      headers: {
        host: "unknownchamber.org",
        "x-forwarded-host": ",",
        cookie: `${SESSION_COOKIE_NAME}=${angicalToken}`,
      },
    });
    const resMalformedXfh = await middleware(reqMalformedXfh);
    expect(resMalformedXfh.status).toBe(307);
    expect(resMalformedXfh.headers.get("location")).toContain("/login?error=wrong_chamber");

    // 2. customDomain com www. no /dashboard -> passa sem redirecionar
    const reqWww = new NextRequest("https://www.camaratanque.pi.gov.br/dashboard", {
      headers: {
        host: "www.camaratanque.pi.gov.br",
        cookie: `${SESSION_COOKIE_NAME}=${tanqueWwwToken}`,
      },
    });
    const resWww = await middleware(reqWww);
    expect(resWww.status).toBe(200);
    expect(resWww.headers.get("location")).toBeNull();

    // 3. Sessão de Angical tentando acessar domínio desconhecido -> redireciona para wrong_chamber
    const reqUnknown = new NextRequest("https://unknownchamber.org/dashboard", {
      headers: {
        host: "unknownchamber.org",
        cookie: `${SESSION_COOKIE_NAME}=${angicalToken}`,
      },
    });
    const resUnknown = await middleware(reqUnknown);
    expect(resUnknown.status).toBe(307);
    expect(resUnknown.headers.get("location")).toContain("/login?error=wrong_chamber");

    // 4. ?chamber=angical-pi NÃO pode sobrescrever domínio externo de 2 rótulos ou www.
    const reqQuerySpoof = new NextRequest("https://unknownchamber.org/?chamber=angical-pi", {
      headers: {
        host: "unknownchamber.org",
        [CHAMBER_SLUG_HEADER]: "angical-pi",
        [CHAMBER_SOURCE_HEADER]: "default",
      },
    });
    const resQuerySpoof = await middleware(reqQuerySpoof);
    expect(resQuerySpoof.status).toBe(200);
    expect(resQuerySpoof.headers.get(`x-middleware-request-${CHAMBER_SOURCE_HEADER}`)).toBe(
      "custom_domain"
    );
    expect(resQuerySpoof.headers.get(`x-middleware-request-${CHAMBER_HOST_HEADER}`)).toBe(
      "unknownchamber.org"
    );
    expect(resQuerySpoof.headers.get(`x-middleware-request-${CHAMBER_SLUG_HEADER}`)).toBeNull();

    // 5. Helper doesSessionMatchHostTenant valida SUPER_ADMIN e bloqueia cross-tenant
    expect(
      doesSessionMatchHostTenant({
        sessionRole: "SUPER_ADMIN",
        sessionChamberSlug: "angical-pi",
        sessionChamberCustomDomain: null,
        resolvedSlug: null,
        resolvedSource: "custom_domain",
        cleanHost: "unknownchamber.org",
      })
    ).toBe(true);
    expect(
      doesSessionMatchHostTenant({
        sessionRole: "PRESIDENT",
        sessionChamberSlug: "angical-pi",
        sessionChamberCustomDomain: null,
        resolvedSlug: null,
        resolvedSource: "custom_domain",
        cleanHost: "unknownchamber.org",
      })
    ).toBe(false);
  });

  it("rejeita assinatura JWT sem AUTH_SECRET forte em produção", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.AUTH_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      process.env.AUTH_SECRET = "dev-camara-digital-saas-secret-key-change-in-production-2026";
      await expect(
        signSessionToken({
          userId: "u1",
          chamberId: "c1",
          chamberSlug: "angical-pi",
          role: "PRESIDENT",
          name: "Teste",
          email: "t@t.br",
          councilorId: null,
        })
      ).rejects.toThrow("AUTH_SECRET");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      process.env.AUTH_SECRET = prevSecret;
    }
  });

  it("mascara CPF conforme LGPD e normaliza busca sem acentos e plurais (PNTP 1.4)", () => {
    expect(maskCpf("123.456.789-01")).toBe("***.456.789-**");
    expect(maskCpf("invalido")).toBe("***.***.***-**");
    expect(normalizeSearchText("  Licitação  Pública — Orçamento  ")).toBe(
      "licitacao publica — orcamento"
    );
    expect(normalizeSearchText("Licitações Públicas")).toBe(
      normalizeSearchText("Licitação Pública")
    );
    expect(normalizeSearchText("Contratos Fiscais")).toBe(
      normalizeSearchText("Contrato Fiscal")
    );
    expect(normalizeSearchText("Vereadores")).toBe(normalizeSearchText("Vereador"));
    expect(normalizeSearchText("Bens Móveis e Combustíveis")).toBe(
      normalizeSearchText("Bem Móvel e Combustível")
    );
    expect(formatCurrencyBRL(121500)).toContain("121.500,00");
    expect(formatSessionDayOfWeek(5)).toBe("sextas-feiras");
    expect(formatSessionDayOfWeek(2)).toBe("terças-feiras");
  });
});

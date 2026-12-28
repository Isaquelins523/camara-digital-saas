import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/jwt";
import { prisma } from "@/lib/prisma";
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
import { DELETE as deleteUpload, POST as postUpload } from "@/app/api/uploads/route";
import { GET as getUpload } from "@/app/api/uploads/[chamberId]/[category]/[filename]/route";
import { PATCH as patchChamberSettings } from "@/app/api/configuracoes/chamber/route";
import { POST as postProposition } from "@/app/api/legislativo/propositions/route";
import { detectFileMagicBytes, readUploadFile } from "@/lib/uploads";

const CHAMBER_A_SLUG = "qa-uploads-chamber-a";
const CHAMBER_B_SLUG = "qa-uploads-chamber-b";

// Minimal valid 1x1 PNG magic bytes + IHDR/IDAT/IEND payload
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

// Valid minimal PDF payload
const VALID_PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "utf8"
);

function setTenantContext(slug: string, token: string | null) {
  mockState.cookieToken = token;
  mockState.requestHeaders = new Headers({
    [CHAMBER_HOST_HEADER]: "localhost",
    [CHAMBER_SLUG_HEADER]: slug,
    [CHAMBER_SOURCE_HEADER]: "query",
    "x-forwarded-for": "127.0.0.1",
  });
}

function makeUploadPostRequest(
  formData: FormData,
  extraHeaders?: Record<string, string>
): NextRequest {
  return new NextRequest("http://localhost:3000/api/uploads", {
    method: "POST",
    headers: {
      host: "localhost:3000",
      ...(extraHeaders ?? {}),
    },
    body: formData,
  });
}

function makeUploadGetRequest(
  url: string,
  extraHeaders?: Record<string, string>
): NextRequest {
  return new NextRequest(url, {
    method: "GET",
    headers: {
      host: "localhost:3000",
      ...(extraHeaders ?? {}),
    },
  });
}

function parseUploadUrlSegments(uploadUrl: string): {
  chamberId: string;
  category: string;
  filename: string;
} {
  const parts = uploadUrl.replace(/^\/api\/uploads\//, "").split("/");
  return {
    chamberId: parts[0] ?? "",
    category: parts[1] ?? "",
    filename: parts[2] ?? "",
  };
}

describe("Uploads Seguros, Magic Bytes, Path Traversal, Multi-Tenant e Privacidade (SPEC §4)", () => {
  let originalUploadsDir: string | undefined;
  let tempUploadsDir = "";

  let chamberAId = "";
  let chamberBId = "";

  let adminAToken = "";
  let secretaryAToken = "";
  let fleetAToken = "";
  let councilorAToken = "";
  let adminBToken = "";
  let fleetBToken = "";

  let propositionAId = "";
  let fuelLogAId = "";
  let minutesAId = "";

  beforeAll(async () => {
    originalUploadsDir = process.env.UPLOADS_DIR;
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), "camara-uploads-qa-"));
    process.env.UPLOADS_DIR = tempUploadsDir;

    await prisma.chamber.deleteMany({
      where: { slug: { in: [CHAMBER_A_SLUG, CHAMBER_B_SLUG] } },
    });

    const [chamberA, chamberB] = await Promise.all([
      prisma.chamber.create({
        data: {
          slug: CHAMBER_A_SLUG,
          customDomain: "qa-uploads-a.pi.gov.br",
          name: "Câmara QA Uploads A",
          officialName: "Poder Legislativo QA Uploads A",
          cnpj: "71.717.717/0001-71",
          municipality: "Cidade A",
          state: "PI",
          address: "Rua A, 100",
          phone: "(86) 3711-0000",
          email: "contato@qa-uploads-a.pi.gov.br",
          dpoName: "DPO A",
          dpoEmail: "dpo@qa-uploads-a.pi.gov.br",
          isActive: true,
        },
      }),
      prisma.chamber.create({
        data: {
          slug: CHAMBER_B_SLUG,
          customDomain: "qa-uploads-b.pi.gov.br",
          name: "Câmara QA Uploads B",
          officialName: "Poder Legislativo QA Uploads B",
          cnpj: "72.727.727/0001-72",
          municipality: "Cidade B",
          state: "PI",
          address: "Rua B, 200",
          phone: "(86) 3722-0000",
          email: "contato@qa-uploads-b.pi.gov.br",
          dpoName: "DPO B",
          dpoEmail: "dpo@qa-uploads-b.pi.gov.br",
          isActive: true,
        },
      }),
    ]);

    chamberAId = chamberA.id;
    chamberBId = chamberB.id;

    const passwordHash = await hashPassword("QaUploads@2026");

    const [adminA, secretaryA, fleetA, councilorA, adminB, fleetB] = await Promise.all([
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Admin A",
          email: "admin-a@qa-uploads.pi.gov.br",
          passwordHash,
          role: "CHAMBER_ADMIN",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Secretária A",
          email: "sec-a@qa-uploads.pi.gov.br",
          passwordHash,
          role: "LEGISLATIVE_SECRETARY",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Gestor Frota A",
          email: "frota-a@qa-uploads.pi.gov.br",
          passwordHash,
          role: "ASSET_FLEET_MANAGER",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberAId,
          name: "Vereador A",
          email: "vereador-a@qa-uploads.pi.gov.br",
          passwordHash,
          role: "COUNCILOR",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberBId,
          name: "Admin B",
          email: "admin-b@qa-uploads.pi.gov.br",
          passwordHash,
          role: "CHAMBER_ADMIN",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          chamberId: chamberBId,
          name: "Gestor Frota B",
          email: "frota-b@qa-uploads.pi.gov.br",
          passwordHash,
          role: "ASSET_FLEET_MANAGER",
          isActive: true,
        },
      }),
    ]);

    adminAToken = (
      await createUserSession({
        payload: {
          userId: adminA.id,
          chamberId: chamberAId,
          chamberSlug: CHAMBER_A_SLUG,
          chamberCustomDomain: null,
          role: "CHAMBER_ADMIN",
          name: adminA.name,
          email: adminA.email,
          councilorId: null,
        },
      })
    ).token;

    secretaryAToken = (
      await createUserSession({
        payload: {
          userId: secretaryA.id,
          chamberId: chamberAId,
          chamberSlug: CHAMBER_A_SLUG,
          chamberCustomDomain: null,
          role: "LEGISLATIVE_SECRETARY",
          name: secretaryA.name,
          email: secretaryA.email,
          councilorId: null,
        },
      })
    ).token;

    fleetAToken = (
      await createUserSession({
        payload: {
          userId: fleetA.id,
          chamberId: chamberAId,
          chamberSlug: CHAMBER_A_SLUG,
          chamberCustomDomain: null,
          role: "ASSET_FLEET_MANAGER",
          name: fleetA.name,
          email: fleetA.email,
          councilorId: null,
        },
      })
    ).token;

    councilorAToken = (
      await createUserSession({
        payload: {
          userId: councilorA.id,
          chamberId: chamberAId,
          chamberSlug: CHAMBER_A_SLUG,
          chamberCustomDomain: null,
          role: "COUNCILOR",
          name: councilorA.name,
          email: councilorA.email,
          councilorId: null,
        },
      })
    ).token;

    adminBToken = (
      await createUserSession({
        payload: {
          userId: adminB.id,
          chamberId: chamberBId,
          chamberSlug: CHAMBER_B_SLUG,
          chamberCustomDomain: null,
          role: "CHAMBER_ADMIN",
          name: adminB.name,
          email: adminB.email,
          councilorId: null,
        },
      })
    ).token;

    fleetBToken = (
      await createUserSession({
        payload: {
          userId: fleetB.id,
          chamberId: chamberBId,
          chamberSlug: CHAMBER_B_SLUG,
          chamberCustomDomain: null,
          role: "ASSET_FLEET_MANAGER",
          name: fleetB.name,
          email: fleetB.email,
          councilorId: null,
        },
      })
    ).token;

    const propA = await prisma.proposition.create({
      data: {
        chamberId: chamberAId,
        protocolNumber: "PROT-2026-9001",
        number: 1,
        year: 2026,
        type: "PL_LEGISLATIVE",
        origin: "LEGISLATIVE",
        authorName: "Vereador A",
        summary: "Projeto de teste para anexo PDF seguro",
        fullText: "Texto integral do projeto de lei de teste.",
      },
    });
    propositionAId = propA.id;

    const vehicleA = await prisma.vehicle.create({
      data: {
        chamberId: chamberAId,
        plate: "QAU2026",
        brand: "Fiat",
        model: "Strada",
        year: 2025,
        fuelType: "FLEX",
        tankCapacityLiters: 55,
        expectedMinKmPerLiter: 8,
        expectedMaxKmPerLiter: 14,
        currentOdometerKm: 1000,
        monthlyQuotaLiters: 300,
        department: "Presidência",
      },
    });

    const driverA = await prisma.driver.create({
      data: {
        chamberId: chamberAId,
        name: "Motorista Teste A",
        cpfMasked: "***.111.222-**",
        cnhNumber: "12345678900",
        cnhCategory: "B",
        cnhExpiresAt: new Date("2029-12-31T00:00:00.000Z"),
      },
    });

    const fuelLogA = await prisma.fuelLog.create({
      data: {
        chamberId: chamberAId,
        vehicleId: vehicleA.id,
        driverId: driverA.id,
        requisitionNumber: "REQ-QA-001",
        stationName: "Posto Central QA",
        fuelType: "GASOLINA",
        liters: 30,
        unitPrice: 5.89,
        totalValue: 176.7,
        odometerKm: 1200,
        authorizedByUserId: fleetA.id,
      },
    });
    fuelLogAId = fuelLogA.id;

    const sessionA = await prisma.legislativeSession.create({
      data: {
        chamberId: chamberAId,
        number: 99,
        year: 2026,
        type: "ORDINARY",
        title: "Sessão QA Ata Upload",
        scheduledAt: new Date("2026-05-01T19:00:00.000Z"),
        status: "CLOSED",
      },
    });

    const minutesA = await prisma.sessionMinutes.create({
      data: {
        chamberId: chamberAId,
        sessionId: sessionA.id,
        minutesNumber: 99,
        year: 2026,
        autoGeneratedContent: "Ata automática da sessão QA para teste de anexo PDF.",
        editedContent: "Ata finalizada da sessão QA para teste de anexo e remoção.",
        status: "FINALIZED_PUBLISHED",
        publishedAt: new Date("2026-05-02T10:00:00.000Z"),
      },
    });
    minutesAId = minutesA.id;
  });

  beforeEach(() => {
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();
  });

  afterAll(async () => {
    await prisma.chamber.deleteMany({
      where: { slug: { in: [CHAMBER_A_SLUG, CHAMBER_B_SLUG] } },
    });
    if (tempUploadsDir) {
      await fs.rm(tempUploadsDir, { recursive: true, force: true });
    }
    if (originalUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR;
    } else {
      process.env.UPLOADS_DIR = originalUploadsDir;
    }
    await prisma.$disconnect();
  });

  it("1. Upload válido de PNG em chamber-logo retorna 201, atualiza Chamber.logoUrl e GET público retorna headers seguros", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);

    const formData = new FormData();
    formData.append(
      "file",
      new File([VALID_PNG_BYTES], "brasao-original.png", { type: "image/png" })
    );
    formData.append("category", "chamber-logo");

    const uploadRes = await postUpload(makeUploadPostRequest(formData));
    expect(uploadRes.status).toBe(201);

    const uploadBody = await uploadRes.json();
    expect(uploadBody.category).toBe("chamber-logo");
    expect(uploadBody.mimeType).toBe("image/png");
    expect(uploadBody.sizeBytes).toBe(VALID_PNG_BYTES.byteLength);
    expect(uploadBody.url).toMatch(
      new RegExp(`^/api/uploads/${chamberAId}/chamber-logo/[0-9]+-[a-f0-9]+\\.png$`)
    );

    const updatedChamber = await prisma.chamber.findUnique({
      where: { id: chamberAId },
      select: { logoUrl: true },
    });
    expect(updatedChamber?.logoUrl).toBe(uploadBody.url);

    // Verifica que o arquivo foi gravado exatamente dentro do UPLOADS_DIR isolado
    const segments = parseUploadUrlSegments(uploadBody.url);
    const diskPath = path.join(
      tempUploadsDir,
      segments.chamberId,
      segments.category,
      segments.filename
    );
    const diskBytes = await fs.readFile(diskPath);
    expect(diskBytes.equals(VALID_PNG_BYTES)).toBe(true);

    // GET público sem login (simulando imagem onde middleware não injeta x-chamber-source)
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers({
      host: "localhost:3000",
    });

    const getRes = await getUpload(
      makeUploadGetRequest(
        `http://localhost:3000${uploadBody.url}?chamber=${CHAMBER_A_SLUG}`
      ),
      { params: Promise.resolve(segments) }
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("content-type")).toBe("image/png");
    expect(getRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(getRes.headers.get("cache-control")).toBe("public, max-age=86400");
    const responseBuf = Buffer.from(await getRes.arrayBuffer());
    expect(responseBuf.equals(VALID_PNG_BYTES)).toBe(true);
  });

  it("2. Upload válido de PDF em proposition-pdf com entityId retorna 201, atualiza Proposition.attachmentUrl e permite GET público", async () => {
    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);

    const formData = new FormData();
    formData.append(
      "file",
      new File([VALID_PDF_BYTES], "projeto-lei.pdf", { type: "application/pdf" })
    );
    formData.append("category", "proposition-pdf");
    formData.append("entityId", propositionAId);

    const uploadRes = await postUpload(makeUploadPostRequest(formData));
    expect(uploadRes.status).toBe(201);

    const uploadBody = await uploadRes.json();
    expect(uploadBody.category).toBe("proposition-pdf");
    expect(uploadBody.mimeType).toBe("application/pdf");
    expect(uploadBody.url).toMatch(
      new RegExp(`^/api/uploads/${chamberAId}/proposition-pdf/[0-9]+-[a-f0-9]+\\.pdf$`)
    );

    const updatedProp = await prisma.proposition.findUnique({
      where: { id: propositionAId },
      select: { attachmentUrl: true },
    });
    expect(updatedProp?.attachmentUrl).toBe(uploadBody.url);

    // GET sem sessão (PNTP 1.1)
    setTenantContext(CHAMBER_A_SLUG, null);
    const segments = parseUploadUrlSegments(uploadBody.url);
    const getRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`),
      { params: Promise.resolve(segments) }
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("content-type")).toBe("application/pdf");
    expect(getRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(getRes.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("3. Bloqueia arquivo falsificado (.png / image/png contendo <script>alert(1)</script>) com 400 via magic bytes", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);

    const maliciousPayload = Buffer.from("<script>alert(1)</script>", "utf8");
    const formData = new FormData();
    formData.append(
      "file",
      new File([maliciousPayload], "evil.png", { type: "image/png" })
    );
    formData.append("category", "chamber-logo");

    const res = await postUpload(makeUploadPostRequest(formData));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("INVALID_MAGIC_BYTES");
  });

  it("4. Bloqueia SVG, arquivo vazio (0 bytes) e payload exceeding Content-Length (413)", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);

    // SVG não permitido (prevenção XSS armazenado)
    const svgForm = new FormData();
    svgForm.append(
      "file",
      new File(['<svg onload="alert(1)"></svg>'], "logo.svg", {
        type: "image/svg+xml",
      })
    );
    svgForm.append("category", "chamber-logo");
    const svgRes = await postUpload(makeUploadPostRequest(svgForm));
    expect(svgRes.status).toBe(400);

    // Arquivo vazio (0 bytes)
    const emptyForm = new FormData();
    emptyForm.append(
      "file",
      new File([Buffer.alloc(0)], "vazio.png", { type: "image/png" })
    );
    emptyForm.append("category", "chamber-logo");
    const emptyRes = await postUpload(makeUploadPostRequest(emptyForm));
    expect(emptyRes.status).toBe(400);

    // Proteção OOM via Content-Length > 15 MB
    const oversizedForm = new FormData();
    oversizedForm.append(
      "file",
      new File([VALID_PNG_BYTES], "ok.png", { type: "image/png" })
    );
    oversizedForm.append("category", "chamber-logo");
    const oomRes = await postUpload(
      makeUploadPostRequest(oversizedForm, {
        "content-length": String(16 * 1024 * 1024),
      })
    );
    expect(oomRes.status).toBe(413);
  });

  it("5. Bloqueia tentativas de Path Traversal (../../.env, .., barra invertida) com 400/404", async () => {
    setTenantContext(CHAMBER_A_SLUG, null);

    const traversalAttempts = [
      { chamberId: chamberAId, category: "chamber-logo", filename: "../../.env" },
      { chamberId: "..", category: "chamber-logo", filename: "secret.png" },
      { chamberId: chamberAId, category: "chamber-logo", filename: "..\\secret.png" },
      { chamberId: chamberAId, category: "chamber-logo", filename: "123-abc.png%00.pdf" },
    ];

    for (const attempt of traversalAttempts) {
      const res = await getUpload(
        makeUploadGetRequest(
          `http://localhost:3000/api/uploads/${encodeURIComponent(attempt.chamberId)}/${attempt.category}/${encodeURIComponent(attempt.filename)}`
        ),
        { params: Promise.resolve(attempt) }
      );
      expect([400, 404]).toContain(res.status);
    }
  });

  it("6. Isolamento Multi-Câmara: Câmara B não consegue vincular upload em entityId da Câmara A nem baixar arquivos da Câmara A", async () => {
    // Primeiro garante um arquivo válido na Câmara A
    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);
    const propForm = new FormData();
    propForm.append(
      "file",
      new File([VALID_PDF_BYTES], "doc-a.pdf", { type: "application/pdf" })
    );
    propForm.append("category", "proposition-pdf");
    propForm.append("entityId", propositionAId);
    const uploadARes = await postUpload(makeUploadPostRequest(propForm));
    expect(uploadARes.status).toBe(201);
    const uploadABody = await uploadARes.json();
    const segmentsA = parseUploadUrlSegments(uploadABody.url);

    // Usuário/host da Câmara B tenta sobrescrever propositionAId (ou chamber-logo da Câmara A)
    setTenantContext(CHAMBER_B_SLUG, adminBToken);
    const crossLogoForm = new FormData();
    crossLogoForm.append(
      "file",
      new File([VALID_PNG_BYTES], "hijack.png", { type: "image/png" })
    );
    crossLogoForm.append("category", "chamber-logo");
    crossLogoForm.append("entityId", chamberAId);
    const crossLogoRes = await postUpload(makeUploadPostRequest(crossLogoForm));
    expect([403, 404]).toContain(crossLogoRes.status);

    const crossPropForm = new FormData();
    crossPropForm.append(
      "file",
      new File([VALID_PDF_BYTES], "hijack.pdf", { type: "application/pdf" })
    );
    crossPropForm.append("category", "proposition-pdf");
    crossPropForm.append("entityId", propositionAId);
    const crossPropRes = await postUpload(makeUploadPostRequest(crossPropForm));
    expect([403, 404]).toContain(crossPropRes.status);

    // Garante que attachmentUrl da Câmara A não foi alterado pela Câmara B
    const propAfter = await prisma.proposition.findUnique({
      where: { id: propositionAId },
      select: { attachmentUrl: true },
    });
    expect(propAfter?.attachmentUrl).toBe(uploadABody.url);

    // Host/usuário da Câmara B tenta GET no arquivo público da Câmara A -> bloqueado (403/404)
    const crossGetRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadABody.url}`),
      { params: Promise.resolve(segmentsA) }
    );
    expect([403, 404]).toContain(crossGetRes.status);
  });

  it("7. Privacidade de fuel-receipt: exige autenticação e fleet:manage na mesma Câmara", async () => {
    setTenantContext(CHAMBER_A_SLUG, fleetAToken);

    const formData = new FormData();
    formData.append(
      "file",
      new File([VALID_PNG_BYTES], "hodometro.png", { type: "image/png" })
    );
    formData.append("category", "fuel-receipt");
    formData.append("entityId", fuelLogAId);

    const uploadRes = await postUpload(makeUploadPostRequest(formData));
    expect(uploadRes.status).toBe(201);
    const uploadBody = await uploadRes.json();
    const segments = parseUploadUrlSegments(uploadBody.url);

    const updatedLog = await prisma.fuelLog.findUnique({
      where: { id: fuelLogAId },
      select: { odometerPhotoUrl: true },
    });
    expect(updatedLog?.odometerPhotoUrl).toBe(uploadBody.url);

    // Sem login -> 401
    setTenantContext(CHAMBER_A_SLUG, null);
    const unauthRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`),
      { params: Promise.resolve(segments) }
    );
    expect(unauthRes.status).toBe(401);

    // Usuário da mesma Câmara sem fleet:manage (COUNCILOR) -> 403
    setTenantContext(CHAMBER_A_SLUG, councilorAToken);
    const noPermRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`),
      { params: Promise.resolve(segments) }
    );
    expect(noPermRes.status).toBe(403);

    // Gestor de frota de outra Câmara (Câmara B) -> 403
    setTenantContext(CHAMBER_B_SLUG, fleetBToken);
    const crossChamberRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`),
      { params: Promise.resolve(segments) }
    );
    expect(crossChamberRes.status).toBe(403);

    // Gestor de frota da mesma Câmara (Câmara A) -> 200 com Cache-Control: private, no-store
    setTenantContext(CHAMBER_A_SLUG, fleetAToken);
    const okRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`),
      { params: Promise.resolve(segments) }
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("content-type")).toBe("image/png");
    expect(okRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(okRes.headers.get("cache-control")).toBe("private, no-store");
  });

  it("8. Substituição/limpeza de logoUrl remove arquivo antigo do disco e rejeita URLs inseguras", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);

    // 1º upload de brasão
    const form1 = new FormData();
    form1.append("file", new File([VALID_PNG_BYTES], "logo1.png", { type: "image/png" }));
    form1.append("category", "chamber-logo");
    const res1 = await postUpload(makeUploadPostRequest(form1));
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    const seg1 = parseUploadUrlSegments(body1.url);
    const path1 = path.join(tempUploadsDir, seg1.chamberId, seg1.category, seg1.filename);
    await expect(fs.access(path1)).resolves.toBeUndefined();

    // 2º upload substitui e remove o 1º do disco
    const form2 = new FormData();
    form2.append("file", new File([VALID_PNG_BYTES], "logo2.png", { type: "image/png" }));
    form2.append("category", "chamber-logo");
    const res2 = await postUpload(makeUploadPostRequest(form2));
    expect(res2.status).toBe(201);
    const body2 = await res2.json();
    const seg2 = parseUploadUrlSegments(body2.url);
    const path2 = path.join(tempUploadsDir, seg2.chamberId, seg2.category, seg2.filename);
    await expect(fs.access(path2)).resolves.toBeUndefined();
    await expect(fs.access(path1)).rejects.toThrow();

    // PATCH rejeita esquema javascript:
    const badPatch = await patchChamberSettings(
      new NextRequest("http://localhost:3000/api/configuracoes/chamber", {
        method: "PATCH",
        headers: { "content-type": "application/json", host: "localhost:3000" },
        body: JSON.stringify({ logoUrl: "javascript:alert(1)" }),
      })
    );
    expect(badPatch.status).toBe(400);

    // PATCH com logoUrl: null limpa no banco e apaga o 2º arquivo do disco
    const clearPatch = await patchChamberSettings(
      new NextRequest("http://localhost:3000/api/configuracoes/chamber", {
        method: "PATCH",
        headers: { "content-type": "application/json", host: "localhost:3000" },
        body: JSON.stringify({ logoUrl: null }),
      })
    );
    expect(clearPatch.status).toBe(200);
    await expect(fs.access(path2)).rejects.toThrow();
  });

  it("9. POST /api/legislativo/propositions aceita /api/uploads/... e rejeita esquema javascript:", async () => {
    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);

    const uploadForm = new FormData();
    uploadForm.append(
      "file",
      new File([VALID_PDF_BYTES], "anexo-protocolo.pdf", { type: "application/pdf" })
    );
    uploadForm.append("category", "proposition-pdf");
    const uploadRes = await postUpload(makeUploadPostRequest(uploadForm));
    expect(uploadRes.status).toBe(201);
    const uploadBody = await uploadRes.json();

    const badPropRes = await postProposition(
      new NextRequest("http://localhost:3000/api/legislativo/propositions", {
        method: "POST",
        headers: { "content-type": "application/json", host: "localhost:3000" },
        body: JSON.stringify({
          type: "PL_LEGISLATIVE",
          summary: "Projeto de teste com URL insegura no anexo",
          fullText: "Texto integral do projeto de teste com URL insegura.",
          attachmentUrl: "javascript:alert(1)",
        }),
      })
    );
    expect(badPropRes.status).toBe(400);

    const okPropRes = await postProposition(
      new NextRequest("http://localhost:3000/api/legislativo/propositions", {
        method: "POST",
        headers: { "content-type": "application/json", host: "localhost:3000" },
        body: JSON.stringify({
          type: "PL_LEGISLATIVE",
          summary: "Projeto de teste aceitando PDF enviado via /api/uploads",
          fullText: "Texto integral completo do projeto de teste com anexo oficial.",
          attachmentUrl: uploadBody.url,
        }),
      })
    );
    expect(okPropRes.status).toBe(201);
    const okPropBody = await okPropRes.json();
    expect(okPropBody.proposition.attachmentUrl).toBe(uploadBody.url);
  });

  it("10. RBAC no POST /api/uploads: perfil sem permissão recebe 403", async () => {
    setTenantContext(CHAMBER_A_SLUG, councilorAToken);

    const logoForm = new FormData();
    logoForm.append("file", new File([VALID_PNG_BYTES], "logo.png", { type: "image/png" }));
    logoForm.append("category", "chamber-logo");
    const logoRes = await postUpload(makeUploadPostRequest(logoForm));
    expect(logoRes.status).toBe(403);

    const fuelForm = new FormData();
    fuelForm.append("file", new File([VALID_PNG_BYTES], "cupom.png", { type: "image/png" }));
    fuelForm.append("category", "fuel-receipt");
    const fuelRes = await postUpload(makeUploadPostRequest(fuelForm));
    expect(fuelRes.status).toBe(403);
  });

  it("11. GET sem middleware (x-chamber-source ausente) resolve tenant por host/x-forwarded-host/query e bloqueia outro domínio", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);

    const formData = new FormData();
    formData.append(
      "file",
      new File([VALID_PNG_BYTES], "brasao-host.png", { type: "image/png" })
    );
    formData.append("category", "chamber-logo");

    const uploadRes = await postUpload(makeUploadPostRequest(formData));
    expect(uploadRes.status).toBe(201);
    const uploadBody = await uploadRes.json();
    const segments = parseUploadUrlSegments(uploadBody.url);

    // Simula bypass do middleware (extensão .png não passa no matcher): x-chamber-source ausente
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();

    // 1) Resolve Câmara A via x-forwarded-host customDomain (Caddy 2)
    const okHostRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`, {
        host: "qa-uploads-a.pi.gov.br",
        "x-forwarded-host": "qa-uploads-a.pi.gov.br",
      }),
      { params: Promise.resolve(segments) }
    );
    expect(okHostRes.status).toBe(200);
    expect(okHostRes.headers.get("content-type")).toBe("image/png");

    // 2) Bloqueia quando x-forwarded-host aponta para customDomain da Câmara B
    const crossHostRes = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${uploadBody.url}`, {
        host: "qa-uploads-b.pi.gov.br",
        "x-forwarded-host": "qa-uploads-b.pi.gov.br",
      }),
      { params: Promise.resolve(segments) }
    );
    expect(crossHostRes.status).toBe(403);

    // 3) Resolve via ?chamber=<slug> quando host é localhost sem middleware
    const okQueryRes = await getUpload(
      makeUploadGetRequest(
        `http://localhost:3000${uploadBody.url}?chamber=${CHAMBER_A_SLUG}`,
        { host: "localhost:3000" }
      ),
      { params: Promise.resolve(segments) }
    );
    expect(okQueryRes.status).toBe(200);

    // 4) Bloqueia quando ?chamber= pertence à Câmara B
    const crossQueryRes = await getUpload(
      makeUploadGetRequest(
        `http://localhost:3000${uploadBody.url}?chamber=${CHAMBER_B_SLUG}`,
        { host: "localhost:3000" }
      ),
      { params: Promise.resolve(segments) }
    );
    expect(crossQueryRes.status).toBe(403);
  });

  it("12. DELETE /api/uploads remove PDF de Ata FINALIZED_PUBLISHED, apaga arquivo do disco e bloqueia acesso cruzado/não autorizado", async () => {
    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);

    const formData = new FormData();
    formData.append(
      "file",
      new File([VALID_PDF_BYTES], "ata-assinada.pdf", { type: "application/pdf" })
    );
    formData.append("category", "minutes-pdf");
    formData.append("entityId", minutesAId);

    const uploadRes = await postUpload(makeUploadPostRequest(formData));
    expect(uploadRes.status).toBe(201);
    const uploadBody = await uploadRes.json();
    const segments = parseUploadUrlSegments(uploadBody.url);
    const diskPath = path.join(
      tempUploadsDir,
      segments.chamberId,
      segments.category,
      segments.filename
    );
    await expect(fs.access(diskPath)).resolves.toBeUndefined();

    // Sem autenticação -> 401
    setTenantContext(CHAMBER_A_SLUG, null);
    const anonDeleteRes = await deleteUpload(
      new NextRequest(
        `http://localhost:3000/api/uploads?category=minutes-pdf&entityId=${minutesAId}`,
        { method: "DELETE", headers: { host: "localhost:3000" } }
      )
    );
    expect(anonDeleteRes.status).toBe(401);

    // Usuário sem permissão legislativa na mesma Câmara (ASSET_FLEET_MANAGER) -> 403
    setTenantContext(CHAMBER_A_SLUG, fleetAToken);
    const unauthDeleteRes = await deleteUpload(
      new NextRequest(
        `http://localhost:3000/api/uploads?category=minutes-pdf&entityId=${minutesAId}`,
        { method: "DELETE", headers: { host: "localhost:3000" } }
      )
    );
    expect(unauthDeleteRes.status).toBe(403);

    // Outra Câmara (Câmara B) -> 403/404
    setTenantContext(CHAMBER_B_SLUG, adminBToken);
    const crossDeleteRes = await deleteUpload(
      new NextRequest(
        `http://localhost:3000/api/uploads?category=minutes-pdf&entityId=${minutesAId}`,
        { method: "DELETE", headers: { host: "localhost:3000" } }
      )
    );
    expect([403, 404]).toContain(crossDeleteRes.status);

    // Arquivo e vínculo seguem intactos antes da exclusão autorizada
    await expect(fs.access(diskPath)).resolves.toBeUndefined();

    // Secretária da Câmara A remove o PDF vinculado -> 200, pdfUrl = null, arquivo apagado
    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);
    const okDeleteRes = await deleteUpload(
      new NextRequest(
        `http://localhost:3000/api/uploads?category=minutes-pdf&entityId=${minutesAId}`,
        { method: "DELETE", headers: { host: "localhost:3000" } }
      )
    );
    expect(okDeleteRes.status).toBe(200);
    const okDeleteBody = await okDeleteRes.json();
    expect(okDeleteBody.ok).toBe(true);
    expect(okDeleteBody.removedUrl).toBe(uploadBody.url);

    const updatedMinutes = await prisma.sessionMinutes.findUnique({
      where: { id: minutesAId },
      select: { pdfUrl: true, status: true },
    });
    expect(updatedMinutes?.status).toBe("FINALIZED_PUBLISHED");
    expect(updatedMinutes?.pdfUrl).toBeNull();
    await expect(fs.access(diskPath)).rejects.toThrow();

    const auditRemoved = await prisma.auditLog.findFirst({
      where: {
        chamberId: chamberAId,
        action: "FILE_REMOVED",
        entityType: "SessionMinutes",
        entityId: minutesAId,
      },
    });
    expect(auditRemoved).not.toBeNull();
  });

  it("13. Fronteiras de magic bytes, Content-Length omitido/subnotificado e entityId vazio vs inexistente", async () => {
    // WEBP truncado (< 12 bytes) e chunk incorreto (RIFF....WAVE)
    expect(detectFileMagicBytes(Buffer.from("RIFF", "ascii"))).toBeNull();
    expect(detectFileMagicBytes(Buffer.from("RIFF\x00\x00\x00\x00WEB", "ascii"))).toBeNull();
    expect(detectFileMagicBytes(Buffer.from("RIFF\x00\x00\x00\x00WAVE", "ascii"))).toBeNull();
    // PNG truncado (< 8 bytes)
    expect(
      detectFileMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a]))
    ).toBeNull();

    setTenantContext(CHAMBER_A_SLUG, adminAToken);

    // .jpg com bytes PNG -> salvo com extensão .png derivada dos magic bytes
    const jpgExtPngBytes = new FormData();
    jpgExtPngBytes.append(
      "file",
      new File([VALID_PNG_BYTES], "spoofed.jpg", { type: "image/jpeg" })
    );
    jpgExtPngBytes.append("category", "chamber-logo");
    const jpgRes = await postUpload(makeUploadPostRequest(jpgExtPngBytes));
    expect(jpgRes.status).toBe(201);
    const jpgBody = await jpgRes.json();
    expect(jpgBody.mimeType).toBe("image/png");
    expect(jpgBody.filename).toMatch(/\.png$/);

    // Arquivo maxBytes + 1 (2 MB + 1) sem Content-Length e com Content-Length subnotificado -> 413
    const oversizedBuf = Buffer.alloc(2 * 1024 * 1024 + 1, 0);
    VALID_PNG_BYTES.copy(oversizedBuf, 0);

    const omittedForm = new FormData();
    omittedForm.append("file", new File([oversizedBuf], "big.png", { type: "image/png" }));
    omittedForm.append("category", "chamber-logo");
    expect((await postUpload(makeUploadPostRequest(omittedForm))).status).toBe(413);

    const underReportedForm = new FormData();
    underReportedForm.append("file", new File([oversizedBuf], "big.png", { type: "image/png" }));
    underReportedForm.append("category", "chamber-logo");
    expect(
      (await postUpload(makeUploadPostRequest(underReportedForm, { "content-length": "100" })))
        .status
    ).toBe(413);

    // entityId="" vs entityId inexistente em proposition-pdf
    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);
    const emptyEntityForm = new FormData();
    emptyEntityForm.append(
      "file",
      new File([VALID_PDF_BYTES], "avulso.pdf", { type: "application/pdf" })
    );
    emptyEntityForm.append("category", "proposition-pdf");
    emptyEntityForm.append("entityId", "");
    expect((await postUpload(makeUploadPostRequest(emptyEntityForm))).status).toBe(201);

    const missingEntityForm = new FormData();
    missingEntityForm.append(
      "file",
      new File([VALID_PDF_BYTES], "inexistente.pdf", { type: "application/pdf" })
    );
    missingEntityForm.append("category", "proposition-pdf");
    missingEntityForm.append("entityId", "entidade-inexistente-999");
    expect((await postUpload(makeUploadPostRequest(missingEntityForm))).status).toBe(404);
  });

  it("14. GET bloqueia %2e%2e/%252e%252e, dot-segments, .svg/.html, symlinks e trata ?chamber= para SUPER_ADMIN vs não-SUPER_ADMIN", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);
    const logoFd = new FormData();
    logoFd.append("file", new File([VALID_PNG_BYTES], "logo.png", { type: "image/png" }));
    logoFd.append("category", "chamber-logo");
    const logoUp = await (await postUpload(makeUploadPostRequest(logoFd))).json();
    const logoSeg = parseUploadUrlSegments(logoUp.url);

    setTenantContext(CHAMBER_A_SLUG, fleetAToken);
    const fuelFd = new FormData();
    fuelFd.append("file", new File([VALID_PNG_BYTES], "fuel.png", { type: "image/png" }));
    fuelFd.append("category", "fuel-receipt");
    fuelFd.append("entityId", fuelLogAId);
    const fuelUp = await (await postUpload(makeUploadPostRequest(fuelFd))).json();
    const fuelSeg = parseUploadUrlSegments(fuelUp.url);

    // Path traversal / extensões proibidas
    mockState.cookieToken = null;
    mockState.requestHeaders = new Headers();
    const badSegments = [
      { chamberId: chamberAId, category: "chamber-logo", filename: "%2e%2e" },
      { chamberId: chamberAId, category: "chamber-logo", filename: "%252e%252e" },
      { chamberId: chamberAId, category: "chamber-logo", filename: "." },
      { chamberId: chamberAId, category: "chamber-logo", filename: ".." },
      { chamberId: chamberAId, category: "chamber-logo", filename: "logo.svg" },
      { chamberId: chamberAId, category: "chamber-logo", filename: "index.html" },
    ];
    for (const seg of badSegments) {
      const res = await getUpload(
        makeUploadGetRequest(
          `http://localhost:3000/api/uploads/${seg.chamberId}/${seg.category}/${seg.filename}`
        ),
        { params: Promise.resolve(seg) }
      );
      expect(res.status).toBe(400);
    }

    // Rejeição de symlink em readUploadFile
    const lstatSpy = vi.spyOn(fs, "lstat").mockResolvedValueOnce({
      isSymbolicLink: () => true,
      isFile: () => false,
    } as unknown as Awaited<ReturnType<typeof fs.lstat>>);
    try {
      const symlinkResult = await readUploadFile(logoSeg);
      expect(symlinkResult).toBeNull();
    } finally {
      lstatSpy.mockRestore();
    }

    // ?chamber=<outra-camara>: não-SUPER_ADMIN -> 403; SUPER_ADMIN -> 200
    const superUser = await prisma.user.create({
      data: {
        chamberId: chamberBId,
        name: "Super Admin QA",
        email: "super-qa-uploads@qa-uploads.pi.gov.br",
        passwordHash: await hashPassword("QaUploads@2026"),
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    const superToken = (
      await createUserSession({
        payload: {
          userId: superUser.id,
          chamberId: chamberBId,
          chamberSlug: CHAMBER_B_SLUG,
          chamberCustomDomain: null,
          role: "SUPER_ADMIN",
          name: superUser.name,
          email: superUser.email,
          councilorId: null,
        },
      })
    ).token;

    mockState.requestHeaders = new Headers();
    mockState.cookieToken = adminAToken;
    expect(
      (
        await getUpload(
          makeUploadGetRequest(`http://localhost:3000${logoUp.url}?chamber=${CHAMBER_B_SLUG}`),
          { params: Promise.resolve(logoSeg) }
        )
      ).status
    ).toBe(403);

    mockState.cookieToken = superToken;
    expect(
      (
        await getUpload(
          makeUploadGetRequest(`http://localhost:3000${logoUp.url}?chamber=${CHAMBER_B_SLUG}`),
          { params: Promise.resolve(logoSeg) }
        )
      ).status
    ).toBe(200);
    expect(
      (
        await getUpload(
          makeUploadGetRequest(`http://localhost:3000${fuelUp.url}?chamber=${CHAMBER_B_SLUG}`),
          { params: Promise.resolve(fuelSeg) }
        )
      ).status
    ).toBe(200);
  });

  it("15. DELETE /api/uploads: entityId ausente, categoria inválida, cross-tenant e exclusão de chamber-logo", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);
    const logoFd = new FormData();
    logoFd.append("file", new File([VALID_PNG_BYTES], "l.png", { type: "image/png" }));
    logoFd.append("category", "chamber-logo");
    expect((await postUpload(makeUploadPostRequest(logoFd))).status).toBe(201);

    setTenantContext(CHAMBER_A_SLUG, secretaryAToken);
    expect(
      (
        await deleteUpload(
          new NextRequest("http://localhost:3000/api/uploads?category=proposition-pdf", {
            method: "DELETE",
            headers: { host: "localhost:3000" },
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await deleteUpload(
          new NextRequest("http://localhost:3000/api/uploads?category=invalida&entityId=123", {
            method: "DELETE",
            headers: { host: "localhost:3000" },
          })
        )
      ).status
    ).toBe(400);

    setTenantContext(CHAMBER_B_SLUG, adminBToken);
    expect(
      (
        await deleteUpload(
          new NextRequest(
            `http://localhost:3000/api/uploads?category=proposition-pdf&entityId=${propositionAId}`,
            { method: "DELETE", headers: { host: "localhost:3000" } }
          )
        )
      ).status
    ).toBe(404);

    setTenantContext(CHAMBER_A_SLUG, adminAToken);
    const delLogoRes = await deleteUpload(
      new NextRequest("http://localhost:3000/api/uploads?category=chamber-logo", {
        method: "DELETE",
        headers: { host: "localhost:3000" },
      })
    );
    expect(delLogoRes.status).toBe(200);
    const chamberAfter = await prisma.chamber.findUnique({
      where: { id: chamberAId },
      select: { logoUrl: true },
    });
    expect(chamberAfter?.logoUrl).toBeNull();
  });

  it("16. [REGRESSÃO BUG] Spoofing de header x-chamber-source/x-chamber-slug em .png (middleware ignorado) NÃO deve vazar arquivo da Câmara A no domínio da Câmara B", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);
    const logoFd = new FormData();
    logoFd.append("file", new File([VALID_PNG_BYTES], "logo-a.png", { type: "image/png" }));
    logoFd.append("category", "chamber-logo");
    const logoUp = await (await postUpload(makeUploadPostRequest(logoFd))).json();
    const logoSeg = parseUploadUrlSegments(logoUp.url);

    // Middleware não executa em extensões .png/.jpg/.webp; Caddy encaminha headers do cliente sem sanitizar x-chamber-*.
    mockState.cookieToken = null;
    const spoofedHeaders = {
      host: "qa-uploads-b.pi.gov.br",
      "x-forwarded-host": "qa-uploads-b.pi.gov.br",
      "x-chamber-source": "query",
      "x-chamber-slug": CHAMBER_A_SLUG,
    };
    mockState.requestHeaders = new Headers(spoofedHeaders);

    const res = await getUpload(
      makeUploadGetRequest(`http://localhost:3000${logoUp.url}`, spoofedHeaders),
      { params: Promise.resolve(logoSeg) }
    );
    expect(res.status).toBe(403);
  });

  it("17. [REGRESSÃO BUG] Uploads concorrentes em Chamber.logoUrl não devem deixar arquivos órfãos sem referência no disco", async () => {
    setTenantContext(CHAMBER_A_SLUG, adminAToken);
    await prisma.chamber.update({ where: { id: chamberAId }, data: { logoUrl: null } });
    const logoDir = path.join(tempUploadsDir, chamberAId, "chamber-logo");
    await fs.rm(logoDir, { recursive: true, force: true });

    const uploads = await Promise.all(
      Array.from({ length: 5 }, (_, idx) => {
        const fd = new FormData();
        fd.append("file", new File([VALID_PNG_BYTES], `c-${idx}.png`, { type: "image/png" }));
        fd.append("category", "chamber-logo");
        return postUpload(makeUploadPostRequest(fd));
      })
    );
    for (const res of uploads) {
      expect(res.status).toBe(201);
    }

    const filesOnDisk = await fs.readdir(logoDir);
    expect(filesOnDisk.length).toBe(1);
  });
});

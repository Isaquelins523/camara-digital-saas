import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/rbac";
import {
  CHAMBER_HOST_HEADER,
  CHAMBER_SLUG_HEADER,
  CHAMBER_SOURCE_HEADER,
  extractRequestHostHeader,
  getCurrentChamber,
  resolveChamberForRequest,
  resolveTenantFromHost,
} from "@/lib/tenant";
import {
  getUploadCategoryRule,
  isValidChamberIdSegment,
  isValidSafeFilename,
  isValidUploadCategory,
  readUploadFile,
  UploadValidationError,
} from "@/lib/uploads";

export const dynamic = "force-dynamic";

async function resolveCurrentChamberForUploadGet(request: NextRequest) {
  let h: Headers | null = null;
  try {
    h = await headers();
  } catch {
    h = null;
  }

  // Nunca confiar em x-chamber-source / x-chamber-slug enviados pelo cliente (Caddy encaminha
  // headers sem sanitizar e o middleware ignora .png/.jpg/.webp). Resolve sempre a partir do host.
  const hostHeader =
    extractRequestHostHeader(request.headers) ??
    (h ? h.get(CHAMBER_HOST_HEADER) || extractRequestHostHeader(h) : null) ??
    request.nextUrl.host ??
    null;

  const hostResolution = resolveTenantFromHost(hostHeader);

  if (hostResolution.source !== "default") {
    return resolveChamberForRequest({
      hostHeader,
      explicitSlug: hostResolution.slug,
      source: hostResolution.source,
    });
  }

  const querySlug = request.nextUrl.searchParams.get("chamber")?.trim().toLowerCase();
  if (querySlug) {
    return getCurrentChamber(querySlug);
  }

  // Em testes unitários (mock de next/headers sem ?chamber= na URL), `request.headers` não contém
  // x-chamber-*, enquanto `headers()` traz o contexto simulado do middleware. Em HTTP real, ambos
  // compartilham os mesmos headers, portanto x-chamber-* vindo em `request.headers` é ignorado.
  const clientSentChamberHeaders =
    request.headers.has(CHAMBER_SOURCE_HEADER) ||
    request.headers.has(CHAMBER_SLUG_HEADER);

  if (
    !clientSentChamberHeaders &&
    h?.get(CHAMBER_SOURCE_HEADER) === "query" &&
    h.get(CHAMBER_SLUG_HEADER)
  ) {
    return resolveChamberForRequest({
      hostHeader,
      explicitSlug: h.get(CHAMBER_SLUG_HEADER),
      source: "query",
    });
  }

  return resolveChamberForRequest({
    hostHeader,
    explicitSlug: hostResolution.slug,
    source: hostResolution.source,
  });
}

export async function GET(
  request: NextRequest,
  context: {
    params: Promise<{ chamberId: string; category: string; filename: string }>;
  }
) {
  try {
    const { chamberId, category, filename } = await context.params;

    if (!isValidChamberIdSegment(chamberId)) {
      return NextResponse.json(
        { error: "Identificador de Câmara inválido." },
        { status: 400 }
      );
    }

    if (!isValidUploadCategory(category)) {
      return NextResponse.json(
        { error: "Categoria de upload inválida." },
        { status: 400 }
      );
    }

    if (!isValidSafeFilename(filename)) {
      return NextResponse.json(
        { error: "Nome de arquivo inválido." },
        { status: 400 }
      );
    }

    const rule = getUploadCategoryRule(category);
    const currentChamber = await resolveCurrentChamberForUploadGet(request);

    if (!rule.isPublic) {
      // Categoria privada (fuel-receipt)
      if (!currentChamber) {
        return NextResponse.json(
          { error: "Câmara não encontrada." },
          { status: 404 }
        );
      }

      const session = await getSession();
      if (!session) {
        return NextResponse.json(
          { error: "Autenticação obrigatória para acessar comprovantes de frota." },
          { status: 401 }
        );
      }

      if (
        session.role !== "SUPER_ADMIN" &&
        (session.chamberId !== currentChamber.id || currentChamber.id !== chamberId)
      ) {
        return NextResponse.json(
          { error: "Acesso negado para arquivos de outra Câmara Municipal." },
          { status: 403 }
        );
      }

      if (!hasPermission(session.role, "fleet:manage")) {
        return NextResponse.json(
          { error: "Permissão insuficiente para acessar comprovantes de frota." },
          { status: 403 }
        );
      }

      if (session.role === "SUPER_ADMIN" && currentChamber.id !== chamberId) {
        const targetChamber = await prisma.chamber.findFirst({
          where: { id: chamberId, isActive: true },
          select: { id: true },
        });
        if (!targetChamber) {
          return NextResponse.json(
            { error: "Câmara de destino não encontrada ou inativa." },
            { status: 404 }
          );
        }
      }
    } else {
      // Categorias públicas (PNTP 1.1) — ainda exigem isolamento estrito de Câmara
      if (currentChamber?.id !== chamberId) {
        const session = await getSession();
        if (session?.role === "SUPER_ADMIN") {
          const targetChamber = await prisma.chamber.findFirst({
            where: { id: chamberId, isActive: true },
            select: { id: true },
          });
          if (!targetChamber) {
            return NextResponse.json(
              { error: "Câmara não encontrada ou inativa." },
              { status: 404 }
            );
          }
        } else {
          return NextResponse.json(
            { error: "Acesso negado para arquivos de outra Câmara Municipal." },
            { status: 403 }
          );
        }
      }
    }

    const fileResult = await readUploadFile({ chamberId, category, filename });
    if (!fileResult) {
      return NextResponse.json(
        { error: "Arquivo não encontrado." },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(fileResult.buffer), {
      status: 200,
      headers: {
        "Content-Type": fileResult.mimeType,
        "Content-Length": String(fileResult.sizeBytes),
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename="${fileResult.filename}"`,
        "Cache-Control": fileResult.isPublic
          ? "public, max-age=86400"
          : "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof UploadValidationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("[api/uploads GET] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao carregar arquivo." },
      { status: 500 }
    );
  }
}

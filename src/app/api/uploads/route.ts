import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { canUploadCategory, hasPermission } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import {
  deleteLocalUploadIfOwned,
  getUploadCategoryRule,
  isValidUploadCategory,
  MAX_UPLOAD_REQUEST_BYTES,
  saveUploadFile,
  UploadValidationError,
  validateUploadBuffer,
  type UploadCategory,
} from "@/lib/uploads";

export const dynamic = "force-dynamic";

interface ResolvedUploadTarget {
  entityType: string;
  id: string;
  previousUrl: string | null;
  pntpCodes: string[];
}

type PrismaDb = typeof prisma | Prisma.TransactionClient;

async function resolveUploadTarget(
  chamberId: string,
  category: UploadCategory,
  entityId: string | undefined,
  db: PrismaDb = prisma
): Promise<
  | { ok: true; target: ResolvedUploadTarget | null }
  | { ok: false; status: number; error: string }
> {
  if (
    category === "chamber-logo" ||
    category === "organic-law-pdf" ||
    category === "internal-regiment-pdf"
  ) {
    if (entityId && entityId !== chamberId) {
      return {
        ok: false,
        status: 403,
        error: "Não é permitido vincular documento institucional a outra Câmara Municipal.",
      };
    }
    const existing = await db.chamber.findFirst({
      where: { id: chamberId, isActive: true },
      select: {
        id: true,
        logoUrl: true,
        organicLawUrl: true,
        internalRegimentUrl: true,
      },
    });
    if (!existing) {
      return { ok: false, status: 404, error: "Câmara não encontrada." };
    }
    const previousUrl =
      category === "chamber-logo"
        ? existing.logoUrl
        : category === "organic-law-pdf"
        ? existing.organicLawUrl
        : existing.internalRegimentUrl;
    return {
      ok: true,
      target: {
        entityType: "Chamber",
        id: existing.id,
        previousUrl,
        pntpCodes: category === "chamber-logo" ? [] : ["20.2"],
      },
    };
  }

  if (!entityId) {
    return { ok: true, target: null };
  }

  switch (category) {
    case "councilor-photo": {
      const existing = await db.councilorProfile.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, photoUrl: true },
      });
      if (!existing) {
        return { ok: false, status: 404, error: "Vereador não encontrado nesta Câmara." };
      }
      return {
        ok: true,
        target: {
          entityType: "CouncilorProfile",
          id: existing.id,
          previousUrl: existing.photoUrl,
          pntpCodes: [],
        },
      };
    }

    case "proposition-pdf": {
      const existing = await db.proposition.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, attachmentUrl: true },
      });
      if (!existing) {
        return { ok: false, status: 404, error: "Proposição não encontrada nesta Câmara." };
      }
      return {
        ok: true,
        target: {
          entityType: "Proposition",
          id: existing.id,
          previousUrl: existing.attachmentUrl,
          pntpCodes: ["20.3"],
        },
      };
    }

    case "minutes-pdf": {
      const existing = await db.sessionMinutes.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, pdfUrl: true },
      });
      if (!existing) {
        return { ok: false, status: 404, error: "Ata não encontrada nesta Câmara." };
      }
      return {
        ok: true,
        target: {
          entityType: "SessionMinutes",
          id: existing.id,
          previousUrl: existing.pdfUrl,
          pntpCodes: ["20.6"],
        },
      };
    }

    case "opinion-pdf": {
      const existing = await db.committeeReview.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, opinionPdfUrl: true },
      });
      if (!existing) {
        return {
          ok: false,
          status: 404,
          error: "Parecer de comissão não encontrado nesta Câmara.",
        };
      }
      return {
        ok: true,
        target: {
          entityType: "CommitteeReview",
          id: existing.id,
          previousUrl: existing.opinionPdfUrl,
          pntpCodes: ["20.5"],
        },
      };
    }

    case "act-pdf": {
      const existing = await db.legislativeAct.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, documentUrl: true },
      });
      if (!existing) {
        return { ok: false, status: 404, error: "Ato normativo não encontrado nesta Câmara." };
      }
      return {
        ok: true,
        target: {
          entityType: "LegislativeAct",
          id: existing.id,
          previousUrl: existing.documentUrl,
          pntpCodes: ["20.2"],
        },
      };
    }

    case "procurement-pdf": {
      const existing = await db.procurement.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, editalUrl: true },
      });
      if (!existing) {
        return { ok: false, status: 404, error: "Licitação não encontrada nesta Câmara." };
      }
      return {
        ok: true,
        target: {
          entityType: "Procurement",
          id: existing.id,
          previousUrl: existing.editalUrl,
          pntpCodes: ["8.1"],
        },
      };
    }

    case "contract-pdf": {
      const existing = await db.contract.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, contractPdfUrl: true },
      });
      if (!existing) {
        return { ok: false, status: 404, error: "Contrato não encontrado nesta Câmara." };
      }
      return {
        ok: true,
        target: {
          entityType: "Contract",
          id: existing.id,
          previousUrl: existing.contractPdfUrl,
          pntpCodes: ["9.3"],
        },
      };
    }

    case "fiscal-pdf": {
      const existing = await db.fiscalReport.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, type: true, documentUrl: true },
      });
      if (!existing) {
        return {
          ok: false,
          status: 404,
          error: "Relatório fiscal não encontrado nesta Câmara.",
        };
      }
      const pntpCodes =
        existing.type === "PCA"
          ? ["8.6"]
          : existing.type === "PARECER_TCE_CONTAS"
          ? ["20.8"]
          : ["11.5"];
      return {
        ok: true,
        target: {
          entityType: "FiscalReport",
          id: existing.id,
          previousUrl: existing.documentUrl,
          pntpCodes,
        },
      };
    }

    case "fuel-receipt": {
      const existing = await db.fuelLog.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, odometerPhotoUrl: true },
      });
      if (!existing) {
        return {
          ok: false,
          status: 404,
          error: "Registro de abastecimento não encontrado nesta Câmara.",
        };
      }
      return {
        ok: true,
        target: {
          entityType: "FuelLog",
          id: existing.id,
          previousUrl: existing.odometerPhotoUrl,
          pntpCodes: [],
        },
      };
    }

    case "news-cover": {
      const existing = await db.chamberNews.findFirst({
        where: { id: entityId, chamberId },
        select: { id: true, coverImageUrl: true },
      });
      if (!existing) {
        return {
          ok: false,
          status: 404,
          error: "Notícia não encontrada nesta Câmara.",
        };
      }
      return {
        ok: true,
        target: {
          entityType: "ChamberNews",
          id: existing.id,
          previousUrl: existing.coverImageUrl,
          pntpCodes: [],
        },
      };
    }
  }
}

async function applyTargetUrlUpdate(
  tx: Prisma.TransactionClient,
  category: UploadCategory,
  targetId: string,
  url: string | null
): Promise<void> {
  switch (category) {
    case "chamber-logo":
      await tx.chamber.update({
        where: { id: targetId },
        data: { logoUrl: url },
      });
      return;
    case "organic-law-pdf":
      await tx.chamber.update({
        where: { id: targetId },
        data: { organicLawUrl: url },
      });
      return;
    case "internal-regiment-pdf":
      await tx.chamber.update({
        where: { id: targetId },
        data: { internalRegimentUrl: url },
      });
      return;
    case "councilor-photo":
      await tx.councilorProfile.update({
        where: { id: targetId },
        data: { photoUrl: url },
      });
      return;
    case "proposition-pdf":
      await tx.proposition.update({
        where: { id: targetId },
        data: { attachmentUrl: url },
      });
      return;
    case "minutes-pdf":
      await tx.sessionMinutes.update({
        where: { id: targetId },
        data: { pdfUrl: url },
      });
      return;
    case "opinion-pdf":
      await tx.committeeReview.update({
        where: { id: targetId },
        data: { opinionPdfUrl: url },
      });
      return;
    case "act-pdf":
      await tx.legislativeAct.update({
        where: { id: targetId },
        data: { documentUrl: url },
      });
      return;
    case "procurement-pdf":
      await tx.procurement.update({
        where: { id: targetId },
        data: { editalUrl: url },
      });
      return;
    case "contract-pdf":
      await tx.contract.update({
        where: { id: targetId },
        data: { contractPdfUrl: url },
      });
      return;
    case "fiscal-pdf":
      await tx.fiscalReport.update({
        where: { id: targetId },
        data: { documentUrl: url },
      });
      return;
    case "fuel-receipt":
      await tx.fuelLog.update({
        where: { id: targetId },
        data: { odometerPhotoUrl: url },
      });
      return;
    case "news-cover":
      await tx.chamberNews.update({
        where: { id: targetId },
        data: { coverImageUrl: url },
      });
      return;
  }
}

export async function POST(request: NextRequest) {
  try {
    // Proteção contra OOM antes de ler multipart/form-data
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_REQUEST_BYTES) {
        return NextResponse.json(
          { error: "Requisição excede o tamanho máximo permitido (15 MB)." },
          { status: 413 }
        );
      }
    }

    const ctx = await requireApiChamberContext();
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Corpo da requisição multipart/form-data inválido." },
        { status: 400 }
      );
    }

    const rawCategory = formData.get("category");
    const categoryStr = typeof rawCategory === "string" ? rawCategory.trim() : "";
    if (!isValidUploadCategory(categoryStr)) {
      return NextResponse.json(
        { error: "Categoria de upload inválida ou não informada.", code: "INVALID_CATEGORY" },
        { status: 400 }
      );
    }
    const category: UploadCategory = categoryStr;
    const rule = getUploadCategoryRule(category);

    const hasCategoryPermission =
      canUploadCategory(ctx.session.role, category) &&
      rule.allowedPermissions.some((permission) =>
        hasPermission(ctx.session.role, permission)
      );

    if (!hasCategoryPermission) {
      return NextResponse.json(
        { error: "Permissão insuficiente para enviar arquivos desta categoria." },
        { status: 403 }
      );
    }

    const rawEntityId = formData.get("entityId");
    const entityId =
      typeof rawEntityId === "string" ? rawEntityId.trim() || undefined : undefined;

    const rawFile = formData.get("file");
    if (
      !rawFile ||
      typeof rawFile !== "object" ||
      typeof (rawFile as Blob).arrayBuffer !== "function" ||
      typeof (rawFile as Blob).size !== "number"
    ) {
      return NextResponse.json(
        { error: "Campo 'file' é obrigatório para o envio." },
        { status: 400 }
      );
    }

    const file = rawFile as Blob;
    if (file.size <= 0) {
      return NextResponse.json(
        { error: "Arquivo vazio (0 bytes) não é permitido.", code: "EMPTY_FILE" },
        { status: 400 }
      );
    }

    if (file.size > rule.maxBytes) {
      const maxMb = (rule.maxBytes / (1024 * 1024)).toFixed(0);
      return NextResponse.json(
        {
          error: `Arquivo excede o limite máximo de ${maxMb} MB para a categoria ${category}.`,
          code: "FILE_TOO_LARGE",
        },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    try {
      validateUploadBuffer(category, buffer);
    } catch (error) {
      if (error instanceof UploadValidationError) {
        return NextResponse.json(
          { error: error.message, code: error.code },
          { status: error.status }
        );
      }
      throw error;
    }

    const targetResolution = await resolveUploadTarget(
      ctx.chamberId,
      category,
      entityId
    );
    if (!targetResolution.ok) {
      return NextResponse.json(
        { error: targetResolution.error },
        { status: targetResolution.status }
      );
    }

    const target = targetResolution.target;
    const saved = await saveUploadFile({
      chamberId: ctx.chamberId,
      category,
      buffer,
    });

    let replacedPreviousUrl: string | null = null;
    if (target) {
      const lockKey = `${ctx.chamberId}:${category}:${target.id}`;
      try {
        replacedPreviousUrl = await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
          const freshResolution = await resolveUploadTarget(
            ctx.chamberId,
            category,
            target.id,
            tx
          );
          if (!freshResolution.ok || !freshResolution.target) {
            throw new Error("TARGET_NOT_FOUND_IN_TX");
          }
          await applyTargetUrlUpdate(tx, category, target.id, saved.url);
          if (freshResolution.target.pntpCodes.length > 0) {
            await markPntpCriteriaUpdated({
              chamberId: ctx.chamberId,
              codes: freshResolution.target.pntpCodes,
              tx,
            });
          }
          return freshResolution.target.previousUrl;
        });
      } catch (dbError) {
        await deleteLocalUploadIfOwned(saved.url, ctx.chamberId).catch(() => undefined);
        console.error("[api/uploads POST] Prisma update error:", dbError);
        return NextResponse.json(
          { error: "Erro ao atualizar registro vinculado ao arquivo." },
          { status: 500 }
        );
      }

      if (replacedPreviousUrl && replacedPreviousUrl !== saved.url) {
        await deleteLocalUploadIfOwned(replacedPreviousUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "FILE_UPLOADED",
      entityType: target ? target.entityType : "Upload",
      entityId: target ? target.id : saved.filename,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        category: saved.category,
        url: saved.url,
        filename: saved.filename,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        replacedPreviousUrl,
      },
    });

    return NextResponse.json(
      {
        url: saved.url,
        filename: saved.filename,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        category: saved.category,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof UploadValidationError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("[api/uploads POST] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao processar o envio do arquivo." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireApiChamberContext();
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    let rawCategory: unknown = request.nextUrl.searchParams.get("category");
    let rawEntityId: unknown = request.nextUrl.searchParams.get("entityId");

    if (rawCategory === null || rawEntityId === null) {
      const body = await request.json().catch(() => null);
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const record = body as Record<string, unknown>;
        if (rawCategory === null && record.category !== undefined) {
          rawCategory = record.category;
        }
        if (rawEntityId === null && record.entityId !== undefined) {
          rawEntityId = record.entityId;
        }
      }
    }

    const categoryStr = typeof rawCategory === "string" ? rawCategory.trim() : "";
    if (!isValidUploadCategory(categoryStr)) {
      return NextResponse.json(
        { error: "Categoria de upload inválida ou não informada.", code: "INVALID_CATEGORY" },
        { status: 400 }
      );
    }
    const category: UploadCategory = categoryStr;
    const rule = getUploadCategoryRule(category);

    const hasCategoryPermission =
      canUploadCategory(ctx.session.role, category) &&
      rule.allowedPermissions.some((permission) =>
        hasPermission(ctx.session.role, permission)
      );

    if (!hasCategoryPermission) {
      return NextResponse.json(
        { error: "Permissão insuficiente para remover arquivos desta categoria." },
        { status: 403 }
      );
    }

    const entityId =
      typeof rawEntityId === "string" ? rawEntityId.trim() || undefined : undefined;

    const isChamberScopedCategory =
      category === "chamber-logo" ||
      category === "organic-law-pdf" ||
      category === "internal-regiment-pdf";

    if (!isChamberScopedCategory && !entityId) {
      return NextResponse.json(
        { error: "Identificador da entidade ('entityId') é obrigatório para remover o vínculo." },
        { status: 400 }
      );
    }

    const targetResolution = await resolveUploadTarget(
      ctx.chamberId,
      category,
      entityId
    );
    if (!targetResolution.ok) {
      return NextResponse.json(
        { error: targetResolution.error },
        { status: targetResolution.status }
      );
    }

    const target = targetResolution.target;
    if (!target) {
      return NextResponse.json(
        { error: "Registro vinculado não encontrado nesta Câmara." },
        { status: 404 }
      );
    }

    const lockKey = `${ctx.chamberId}:${category}:${target.id}`;
    const removedUrl = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const freshResolution = await resolveUploadTarget(
        ctx.chamberId,
        category,
        target.id,
        tx
      );
      if (!freshResolution.ok || !freshResolution.target) {
        return null;
      }
      await applyTargetUrlUpdate(tx, category, target.id, null);
      if (freshResolution.target.pntpCodes.length > 0) {
        await markPntpCriteriaUpdated({
          chamberId: ctx.chamberId,
          codes: freshResolution.target.pntpCodes,
          tx,
        });
      }
      return freshResolution.target.previousUrl;
    });

    if (removedUrl) {
      await deleteLocalUploadIfOwned(removedUrl, ctx.chamberId).catch(
        () => undefined
      );
    }

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "FILE_REMOVED",
      entityType: target.entityType,
      entityId: target.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        category,
        removedUrl,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        category,
        entityId: target.id,
        removedUrl,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[api/uploads DELETE] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao remover o arquivo vinculado." },
      { status: 500 }
    );
  }
}

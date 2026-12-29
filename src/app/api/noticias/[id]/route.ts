import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { NEWS_MANAGER_ROLES, slugifyNewsTitle } from "@/lib/news";
import { prisma } from "@/lib/prisma";
import { isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import { deleteLocalUploadIfOwned, parseLocalUploadUrl } from "@/lib/uploads";

export const dynamic = "force-dynamic";

const optionalCoverUrlSchema = z.preprocess((val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  }
  return val;
}, z.string().max(500).refine(isSafeUploadOrHttpUrl, "Informe uma URL de capa válida (/api/uploads/... ou http(s)://...).").nullable().optional());

const updateNewsSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "O título deve ter no mínimo 5 caracteres.")
    .max(200)
    .optional(),
  slug: z.string().trim().min(3).max(120).optional(),
  summary: z
    .string()
    .trim()
    .min(10, "O resumo deve ter no mínimo 10 caracteres.")
    .max(600)
    .optional(),
  content: z
    .string()
    .trim()
    .min(20, "O conteúdo deve ter no mínimo 20 caracteres.")
    .max(20000)
    .optional(),
  category: z.string().trim().min(2).max(60).optional(),
  coverImageUrl: optionalCoverUrlSchema,
  isFeatured: z.boolean().optional(),
  published: z.boolean().optional(),
  publishedAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

function isNewsManagerRole(role: string): boolean {
  return (NEWS_MANAGER_ROLES as readonly string[]).includes(role);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiChamberContext();
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    if (!isNewsManagerRole(ctx.session.role)) {
      return NextResponse.json(
        { error: "Permissão insuficiente para editar notícias." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await prisma.chamberNews.findFirst({
      where: { id, chamberId: ctx.chamberId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Notícia não encontrada nesta Câmara." },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = updateNewsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos para atualização." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const updateData: Prisma.ChamberNewsUpdateInput = {};

    if (data.title !== undefined) updateData.title = data.title;
    if (data.summary !== undefined) updateData.summary = data.summary;
    if (data.content !== undefined) updateData.content = data.content;
    if (data.category !== undefined) updateData.category = data.category;
    if (data.coverImageUrl !== undefined) updateData.coverImageUrl = data.coverImageUrl;
    if (data.isFeatured !== undefined) updateData.isFeatured = data.isFeatured;
    if (data.published !== undefined) updateData.published = data.published;
    if (data.publishedAt !== undefined) {
      updateData.publishedAt = new Date(data.publishedAt);
    }

    if (data.slug !== undefined) {
      const nextSlug = slugifyNewsTitle(data.slug);
      if (nextSlug !== existing.slug) {
        const conflict = await prisma.chamberNews.findUnique({
          where: { chamberId_slug: { chamberId: ctx.chamberId, slug: nextSlug } },
          select: { id: true },
        });
        if (conflict && conflict.id !== existing.id) {
          return NextResponse.json(
            { error: "Já existe outra notícia com este identificador (slug) nesta Câmara." },
            { status: 409 }
          );
        }
        updateData.slug = nextSlug;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.isFeatured === true) {
        await tx.chamberNews.updateMany({
          where: { chamberId: ctx.chamberId, isFeatured: true, NOT: { id: existing.id } },
          data: { isFeatured: false },
        });
      }

      return tx.chamberNews.update({
        where: { id: existing.id },
        data: updateData,
        include: {
          author: { select: { id: true, name: true, role: true } },
        },
      });
    });

    if (
      data.coverImageUrl !== undefined &&
      existing.coverImageUrl &&
      existing.coverImageUrl !== updated.coverImageUrl
    ) {
      const parsedOld = parseLocalUploadUrl(existing.coverImageUrl, ctx.chamberId);
      if (parsedOld?.category === "news-cover") {
        await deleteLocalUploadIfOwned(existing.coverImageUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "NEWS_UPDATED",
      entityType: "ChamberNews",
      entityId: updated.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        updatedFields: Object.keys(updateData),
        slug: updated.slug,
      },
    });

    return NextResponse.json({ news: updated }, { status: 200 });
  } catch (error) {
    console.error("[api/noticias/[id] PATCH] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar notícia." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiChamberContext();
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    if (!isNewsManagerRole(ctx.session.role)) {
      return NextResponse.json(
        { error: "Permissão insuficiente para excluir notícias." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await prisma.chamberNews.findFirst({
      where: { id, chamberId: ctx.chamberId },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Notícia não encontrada nesta Câmara." },
        { status: 404 }
      );
    }

    await prisma.chamberNews.delete({
      where: { id: existing.id },
    });

    if (existing.coverImageUrl) {
      const parsedOld = parseLocalUploadUrl(existing.coverImageUrl, ctx.chamberId);
      if (parsedOld?.category === "news-cover") {
        await deleteLocalUploadIfOwned(existing.coverImageUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "NEWS_DELETED",
      entityType: "ChamberNews",
      entityId: existing.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        title: existing.title,
        slug: existing.slug,
      },
    });

    return NextResponse.json({ ok: true, id: existing.id }, { status: 200 });
  } catch (error) {
    console.error("[api/noticias/[id] DELETE] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao excluir notícia." },
      { status: 500 }
    );
  }
}

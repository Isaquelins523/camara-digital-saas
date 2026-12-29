import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { NEWS_CATEGORIES, NEWS_MANAGER_ROLES, slugifyNewsTitle } from "@/lib/news";
import { prisma } from "@/lib/prisma";
import { isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";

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

const createNewsSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "O título deve ter no mínimo 5 caracteres.")
    .max(200, "O título deve ter no máximo 200 caracteres."),
  slug: z
    .string()
    .trim()
    .max(120)
    .optional(),
  summary: z
    .string()
    .trim()
    .min(10, "O resumo deve ter no mínimo 10 caracteres.")
    .max(600, "O resumo deve ter no máximo 600 caracteres."),
  content: z
    .string()
    .trim()
    .min(20, "O conteúdo da notícia deve ter no mínimo 20 caracteres.")
    .max(20000, "O conteúdo excede o limite permitido."),
  category: z
    .string()
    .trim()
    .min(2, "Informe a categoria.")
    .max(60)
    .default("Institucional"),
  coverImageUrl: optionalCoverUrlSchema,
  isFeatured: z.boolean().optional().default(false),
  published: z.boolean().optional().default(true),
  publishedAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

function isNewsManagerRole(role: string): boolean {
  return (NEWS_MANAGER_ROLES as readonly string[]).includes(role);
}

async function generateUniqueSlug(chamberId: string, base: string): Promise<string> {
  const cleanBase = slugifyNewsTitle(base);
  const existing = await prisma.chamberNews.findUnique({
    where: { chamberId_slug: { chamberId, slug: cleanBase } },
    select: { id: true },
  });
  if (!existing) return cleanBase;

  for (let i = 2; i <= 10; i++) {
    const candidate = `${cleanBase}-${i}`;
    const conflict = await prisma.chamberNews.findUnique({
      where: { chamberId_slug: { chamberId, slug: candidate } },
      select: { id: true },
    });
    if (!conflict) return candidate;
  }

  return `${cleanBase}-${crypto.randomBytes(3).toString("hex")}`;
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireApiChamberContext();
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    if (!isNewsManagerRole(ctx.session.role)) {
      return NextResponse.json(
        { error: "Permissão insuficiente para gerenciar notícias e comunicados." },
        { status: 403 }
      );
    }

    const q = request.nextUrl.searchParams.get("q")?.trim() || "";
    const category = request.nextUrl.searchParams.get("category")?.trim() || "";
    const publishedParam = request.nextUrl.searchParams.get("published");

    const where: Prisma.ChamberNewsWhereInput = {
      chamberId: ctx.chamberId,
    };

    if (category && category !== "ALL") {
      where.category = category;
    }
    if (publishedParam === "true") {
      where.published = true;
    } else if (publishedParam === "false") {
      where.published = false;
    }
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { summary: { contains: q, mode: "insensitive" } },
        { content: { contains: q, mode: "insensitive" } },
      ];
    }

    const news = await prisma.chamberNews.findMany({
      where,
      orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
      include: {
        author: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json(
      {
        news,
        categories: NEWS_CATEGORIES,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[api/noticias GET] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao listar notícias da Câmara." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireApiChamberContext();
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    if (!isNewsManagerRole(ctx.session.role)) {
      return NextResponse.json(
        { error: "Permissão insuficiente para publicar notícias e comunicados." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = createNewsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados da notícia inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const slug = await generateUniqueSlug(ctx.chamberId, data.slug || data.title);
    const publishedAt = data.publishedAt ? new Date(data.publishedAt) : new Date();

    const created = await prisma.$transaction(async (tx) => {
      if (data.isFeatured) {
        await tx.chamberNews.updateMany({
          where: { chamberId: ctx.chamberId, isFeatured: true },
          data: { isFeatured: false },
        });
      }

      return tx.chamberNews.create({
        data: {
          chamberId: ctx.chamberId,
          title: data.title,
          slug,
          summary: data.summary,
          content: data.content,
          category: data.category,
          coverImageUrl: data.coverImageUrl ?? null,
          isFeatured: data.isFeatured,
          published: data.published,
          publishedAt,
          authorId: ctx.session.userId,
        },
        include: {
          author: { select: { id: true, name: true, role: true } },
        },
      });
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "NEWS_CREATED",
      entityType: "ChamberNews",
      entityId: created.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        slug: created.slug,
        category: created.category,
        published: created.published,
        isFeatured: created.isFeatured,
      },
    });

    return NextResponse.json({ news: created }, { status: 201 });
  } catch (error) {
    console.error("[api/noticias POST] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao cadastrar notícia." },
      { status: 500 }
    );
  }
}

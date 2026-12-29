import React from "react";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NEWS_MANAGER_ROLES } from "@/lib/news";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import {
  NewsManagerClient,
  type DashboardNewsItem,
} from "@/components/noticias/NewsManagerClient";

export const dynamic = "force-dynamic";

export default async function DashboardNoticiasPage() {
  const session = await requireRole([...NEWS_MANAGER_ROLES]);
  const chamberId = session.chamberId;

  const [chamber, newsRaw] = await Promise.all([
    prisma.chamber.findUnique({
      where: { id: chamberId },
      select: { name: true },
    }),
    prisma.chamberNews.findMany({
      where: { chamberId },
      orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
      include: {
        author: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  const initialNews: DashboardNewsItem[] = newsRaw.map((n) => ({
    id: n.id,
    title: n.title,
    slug: n.slug,
    summary: n.summary,
    content: n.content,
    category: n.category,
    coverImageUrl: n.coverImageUrl,
    isFeatured: n.isFeatured,
    published: n.published,
    publishedAt: n.publishedAt.toISOString(),
    viewsCount: n.viewsCount,
    author: n.author,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Notícias e Comunicados" },
        ]}
      />
      <NewsManagerClient
        chamberName={chamber?.name ?? "Câmara Municipal"}
        initialNews={initialNews}
      />
    </div>
  );
}

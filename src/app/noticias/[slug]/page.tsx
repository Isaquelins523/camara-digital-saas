import React from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Calendar, Eye, User } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { ShareNewsButtons } from "@/components/noticias/ShareNewsButtons";

export const dynamic = "force-dynamic";

export default async function NewsDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [chamber, { slug }] = await Promise.all([getCurrentChamber(), params]);

  if (!chamber) {
    notFound();
  }

  const news = await prisma.chamberNews.findFirst({
    where: {
      chamberId: chamber.id,
      slug,
      published: true,
    },
    include: {
      author: { select: { name: true } },
    },
  });

  if (!news) {
    notFound();
  }

  // Incremento resiliente de visualizações
  const [updatedView, related] = await Promise.all([
    prisma.chamberNews
      .update({
        where: { id: news.id },
        data: { viewsCount: { increment: 1 } },
        select: { viewsCount: true },
      })
      .catch(() => ({ viewsCount: news.viewsCount + 1 })),
    prisma.chamberNews.findMany({
      where: {
        chamberId: chamber.id,
        published: true,
        NOT: { id: news.id },
      },
      orderBy: { publishedAt: "desc" },
      take: 3,
      select: {
        id: true,
        slug: true,
        title: true,
        category: true,
        publishedAt: true,
      },
    }),
  ]);

  const paragraphs = news.content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Notícias e Comunicados", href: "/noticias" },
          { label: news.title },
        ]}
      />

      <article className="overflow-hidden rounded-3xl border border-line bg-surface-elevated shadow-card">
        {news.coverImageUrl && (
          <div className="relative h-64 w-full bg-surface-muted sm:h-80">
            <Image
              src={news.coverImageUrl}
              alt={news.title}
              fill
              unoptimized
              className="object-cover"
            />
          </div>
        )}

        <div className="p-6 sm:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy">{news.category}</Badge>
            {news.isFeatured && <Badge variant="yellow">Destaque</Badge>}
          </div>

          <h1 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight text-civic-950 sm:text-3xl lg:text-4xl">
            {news.title}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
            {news.summary}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-line/80 py-4 text-xs text-ink-muted">
            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-civic-700" aria-hidden="true" />
                Publicado em {formatDateBR(news.publishedAt)}
              </span>
              {news.author?.name && (
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-4 w-4 text-civic-700" aria-hidden="true" />
                  {news.author.name}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Eye className="h-4 w-4 text-civic-700" aria-hidden="true" />
                {updatedView.viewsCount} visualizações
              </span>
            </div>

            <ShareNewsButtons title={news.title} />
          </div>

          <div className="mt-8 space-y-5 text-base leading-relaxed text-ink">
            {paragraphs.map((paragraph, idx) => (
              <p key={idx} className="whitespace-pre-line">
                {paragraph}
              </p>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
            <Link
              href="/noticias"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-civic-900 transition-colors hover:bg-surface-muted"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar para Notícias
            </Link>

            <Link
              href="/transparencia"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-civic-900 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-civic-800"
            >
              Acessar Portal da Transparência
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className="mt-10" aria-labelledby="sec-outras-noticias">
          <h2
            id="sec-outras-noticias"
            className="text-lg font-extrabold tracking-tight text-civic-950"
          >
            Outros comunicados da {chamber.name}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {related.map((item) => (
              <Link
                key={item.id}
                href={`/noticias/${item.slug}`}
                className="group rounded-2xl border border-line bg-surface-elevated p-4 shadow-card transition-all hover:border-civic-300 hover:shadow-elevated"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <Badge variant="slate">{item.category}</Badge>
                  <span className="tabular-nums">{formatDateBR(item.publishedAt)}</span>
                </div>
                <p className="mt-2.5 line-clamp-3 text-sm font-bold text-civic-950 group-hover:text-civic-700">
                  {item.title}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

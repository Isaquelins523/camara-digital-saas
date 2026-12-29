import React from "react";
import Image from "next/image";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRight, Calendar, Eye, Newspaper, Search, Star } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentChamber } from "@/lib/tenant";
import { formatDateBR } from "@/lib/format";
import { NEWS_CATEGORIES } from "@/lib/news";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function PublicNewsListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; categoria?: string }>;
}) {
  const [chamber, params] = await Promise.all([getCurrentChamber(), searchParams]);

  if (!chamber) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-civic-950">
          Câmara Municipal não encontrada ou inativa
        </h1>
      </div>
    );
  }

  const query = params.q?.trim() || "";
  const selectedCategory = params.categoria?.trim() || "";

  const where: Prisma.ChamberNewsWhereInput = {
    chamberId: chamber.id,
    published: true,
  };

  if (selectedCategory) {
    where.category = selectedCategory;
  }

  if (query) {
    where.OR = [
      { title: { contains: query, mode: "insensitive" } },
      { summary: { contains: query, mode: "insensitive" } },
      { content: { contains: query, mode: "insensitive" } },
    ];
  }

  const items = await prisma.chamberNews.findMany({
    where,
    orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }],
    include: {
      author: { select: { name: true } },
    },
  });

  const featured =
    !query && !selectedCategory
      ? items.find((n) => n.isFeatured) ?? items[0] ?? null
      : null;

  const restItems = featured ? items.filter((n) => n.id !== featured.id) : items;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Notícias e Comunicados" },
        ]}
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="navy" dot>
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            Comunicação Oficial do Legislativo
          </Badge>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl lg:text-4xl">
            Notícias e Comunicados — {chamber.name}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted sm:text-base">
            Acompanhe avisos de sessões, audiências públicas, reuniões de comissões e comunicados
            oficiais do Poder Legislativo Municipal.
          </p>
        </div>

        <Link
          href="/transparencia"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 shadow-sm transition-colors hover:bg-civic-50"
        >
          Portal da Transparência
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Busca + Filtro por Categoria */}
      <div className="mt-6 rounded-2xl border border-line bg-surface-elevated p-4 shadow-card sm:p-5">
        <form
          action="/noticias"
          method="GET"
          role="search"
          aria-label="Pesquisar notícias e comunicados"
          className="flex flex-col gap-3 sm:flex-row"
        >
          {selectedCategory && (
            <input type="hidden" name="categoria" value={selectedCategory} />
          )}
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Pesquisar por título, assunto ou palavra-chave..."
              aria-label="Pesquisar notícias"
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-slate-400 focus:border-civic-600 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-civic-900 px-5 text-sm font-bold text-white transition-colors hover:bg-civic-800"
          >
            Filtrar
          </button>
          {(query || selectedCategory) && (
            <Link
              href="/noticias"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              Limpar filtros
            </Link>
          )}
        </form>

        <nav
          aria-label="Filtrar por categoria de notícia"
          className="mt-4 flex flex-wrap gap-2 border-t border-line/70 pt-3.5"
        >
          <Link
            href={query ? `/noticias?q=${encodeURIComponent(query)}` : "/noticias"}
            className={`inline-flex min-h-[38px] items-center rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
              !selectedCategory
                ? "border-civic-900 bg-civic-900 text-white"
                : "border-line bg-surface text-ink-muted hover:bg-civic-50 hover:text-civic-950"
            }`}
          >
            Todas
          </Link>
          {NEWS_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            const href = query
              ? `/noticias?categoria=${encodeURIComponent(cat)}&q=${encodeURIComponent(query)}`
              : `/noticias?categoria=${encodeURIComponent(cat)}`;
            return (
              <Link
                key={cat}
                href={href}
                className={`inline-flex min-h-[38px] items-center rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-civic-900 bg-civic-900 text-white"
                    : "border-line bg-surface text-ink-muted hover:bg-civic-50 hover:text-civic-950"
                }`}
              >
                {cat}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Destaque Principal */}
      {featured && (
        <section className="mt-8" aria-label="Notícia em destaque">
          <Link
            href={`/noticias/${featured.slug}`}
            className="group block overflow-hidden rounded-3xl border border-line bg-surface-elevated shadow-card transition-all hover:border-civic-300 hover:shadow-elevated"
          >
            <div className="grid lg:grid-cols-12">
              {featured.coverImageUrl ? (
                <div className="relative min-h-[240px] bg-civic-950 lg:col-span-5">
                  <Image
                    src={featured.coverImageUrl}
                    alt={featured.title}
                    fill
                    unoptimized
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>
              ) : (
                <div className="bg-civic-hero relative flex min-h-[220px] flex-col justify-between p-6 text-white lg:col-span-5 lg:p-8">
                  <div className="bg-civic-grid pointer-events-none absolute inset-0 opacity-50" />
                  <div className="relative">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-100">
                      <Star className="h-3.5 w-3.5" aria-hidden="true" />
                      Destaque Institucional
                    </span>
                  </div>
                  <div className="relative mt-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                      {featured.category}
                    </p>
                    <p className="mt-1 text-lg font-extrabold leading-snug text-white">
                      {chamber.name}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="yellow">
                      <Star className="h-3 w-3" aria-hidden="true" />
                      Destaque
                    </Badge>
                    <Badge variant="navy">{featured.category}</Badge>
                  </div>

                  <h2 className="mt-4 text-xl font-extrabold leading-snug tracking-tight text-civic-950 group-hover:text-civic-700 sm:text-2xl">
                    {featured.title}
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
                    {featured.summary}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4 text-xs text-ink-muted">
                  <div className="flex flex-wrap items-center gap-4 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-civic-700" aria-hidden="true" />
                      {formatDateBR(featured.publishedAt)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5 text-civic-700" aria-hidden="true" />
                      {featured.viewsCount} visualizações
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-civic-800 group-hover:text-legislative-700">
                    Ler comunicado completo
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* Grade de Notícias */}
      {items.length === 0 ? (
        <Card className="mt-8">
          <CardContent className="py-12 text-center">
            <Newspaper className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-bold text-civic-950">
              Nenhuma notícia ou comunicado encontrado
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Tente alterar o filtro de categoria ou limpar o termo pesquisado.
            </p>
          </CardContent>
        </Card>
      ) : (
        restItems.length > 0 && (
          <section className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Lista de notícias">
            {restItems.map((item) => (
              <Link
                key={item.id}
                href={`/noticias/${item.slug}`}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card transition-all hover:-translate-y-0.5 hover:border-civic-300 hover:shadow-elevated"
              >
                <div>
                  {item.coverImageUrl && (
                    <div className="relative h-44 w-full bg-surface-muted">
                      <Image
                        src={item.coverImageUrl}
                        alt={item.title}
                        fill
                        unoptimized
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </div>
                  )}

                  <div className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="navy">{item.category}</Badge>
                      <span className="inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatDateBR(item.publishedAt)}
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-extrabold leading-snug tracking-tight text-civic-950 group-hover:text-civic-700">
                      {item.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-muted">
                      {item.summary}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-line/70 px-5 py-3.5 text-xs">
                  <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.viewsCount}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-civic-800 group-hover:text-legislative-700">
                    Ler mais
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </section>
        )
      )}
    </div>
  );
}

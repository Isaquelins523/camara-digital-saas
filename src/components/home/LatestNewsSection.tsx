import React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Calendar, Newspaper, Star } from "lucide-react";
import { formatDateBR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

export interface HomeNewsItem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  coverImageUrl: string | null;
  isFeatured: boolean;
  publishedAt: string;
}

export function LatestNewsSection({
  items,
  chamberName,
}: {
  items: HomeNewsItem[];
  chamberName: string;
}) {
  if (items.length === 0) {
    return null;
  }

  const featured = items.find((i) => i.isFeatured) ?? items[0];
  const secondary = items.filter((i) => i.id !== featured.id).slice(0, 2);

  return (
    <section aria-labelledby="sec-ultimas-noticias" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="navy" dot>
            <Newspaper className="h-3 w-3" aria-hidden="true" />
            Comunicação Oficial
          </Badge>
          <h2
            id="sec-ultimas-noticias"
            className="mt-2 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl"
          >
            Últimas Notícias e Comunicados
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Avisos oficiais, audiências públicas e atualizações legislativas da {chamberName}.
          </p>
        </div>

        <Link
          href="/noticias"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 shadow-sm transition-colors hover:bg-civic-50"
        >
          Ver todas as notícias
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Card Destaque */}
        <Link
          href={`/noticias/${featured.slug}`}
          className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card transition-all hover:border-civic-300 hover:shadow-elevated lg:col-span-7"
        >
          <div>
            {featured.coverImageUrl && (
              <div className="relative h-52 w-full bg-surface-muted">
                <Image
                  src={featured.coverImageUrl}
                  alt={featured.title}
                  fill
                  unoptimized
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </div>
            )}

            <div className="p-6">
              <div className="flex flex-wrap items-center gap-2">
                {featured.isFeatured && (
                  <Badge variant="yellow">
                    <Star className="h-3 w-3" aria-hidden="true" />
                    Destaque
                  </Badge>
                )}
                <Badge variant="navy">{featured.category}</Badge>
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatDateBR(featured.publishedAt)}
                </span>
              </div>

              <h3 className="mt-3 text-lg font-extrabold leading-snug tracking-tight text-civic-950 group-hover:text-civic-700 sm:text-xl">
                {featured.title}
              </h3>
              <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-ink-muted">
                {featured.summary}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-line/70 px-6 py-3.5 text-xs">
            <span className="font-semibold text-ink-muted">Comunicado oficial</span>
            <span className="inline-flex items-center gap-1 font-bold text-civic-800 group-hover:text-legislative-700">
              Ler completo
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>

        {/* Lista Lateral Limpa */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {secondary.map((item) => (
            <Link
              key={item.id}
              href={`/noticias/${item.slug}`}
              className="group flex flex-1 flex-col justify-between rounded-2xl border border-line bg-surface-elevated p-5 shadow-card transition-all hover:border-civic-300 hover:shadow-elevated"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <Badge variant="slate">{item.category}</Badge>
                  <span className="tabular-nums">{formatDateBR(item.publishedAt)}</span>
                </div>
                <h3 className="mt-2.5 line-clamp-2 text-base font-extrabold leading-snug text-civic-950 group-hover:text-civic-700">
                  {item.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                  {item.summary}
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-civic-800 group-hover:text-legislative-700">
                Ler comunicado
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

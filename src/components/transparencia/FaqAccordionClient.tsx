"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, HelpCircle, Search } from "lucide-react";
import { normalizeSearchText } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

export interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
  linkHref?: string;
  linkLabel?: string;
}

export function FaqAccordionClient({ items }: { items: FaqItem[] }) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() =>
    items[0] ? { [items[0].id]: true } : {}
  );

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category))),
    [items]
  );

  const filtered = useMemo(() => {
    const q = normalizeSearchText(search);
    return items.filter((item) => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = normalizeSearchText(
        `${item.category} ${item.question} ${item.answer}`
      );
      return haystack.includes(q);
    });
  }, [items, search, selectedCategory]);

  function toggleItem(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-surface-elevated p-4 shadow-card sm:p-5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Digite uma dúvida (ex.: sessao, votar, duodecimo, esic, lgpd, ouvidoria)..."
            aria-label="Pesquisar nas perguntas frequentes"
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-slate-400 focus:border-civic-600 focus:bg-white"
          />
        </div>

        <div
          role="tablist"
          aria-label="Categorias do FAQ"
          className="mt-4 flex flex-wrap gap-2 border-t border-line/70 pt-3.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "ALL"}
            onClick={() => setSelectedCategory("ALL")}
            className={`min-h-[40px] rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
              selectedCategory === "ALL"
                ? "border-civic-900 bg-civic-900 text-white"
                : "border-line bg-surface text-ink-muted hover:bg-civic-50 hover:text-civic-950"
            }`}
          >
            Todas ({items.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
                selectedCategory === cat
                  ? "border-civic-900 bg-civic-900 text-white"
                  : "border-line bg-surface text-ink-muted hover:bg-civic-50 hover:text-civic-950"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface-elevated p-10 text-center shadow-card">
          <HelpCircle className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
          <p className="mt-3 text-base font-bold text-civic-950">
            Nenhuma pergunta encontrada para &ldquo;{search}&rdquo;
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Se sua dúvida não estiver listada, você pode enviar um pedido formal pelo{" "}
            <Link href="/transparencia/esic" className="font-bold text-civic-800 hover:underline">
              e-SIC
            </Link>{" "}
            ou falar com a{" "}
            <Link
              href="/transparencia/ouvidoria"
              className="font-bold text-legislative-700 hover:underline"
            >
              Ouvidoria Legislativa
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isOpen = Boolean(openIds[item.id]);
            const panelId = `faq-panel-${item.id}`;
            const buttonId = `faq-btn-${item.id}`;
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
              >
                <h2 className="m-0">
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(item.id)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted/50"
                  >
                    <div className="space-y-1">
                      <Badge variant="slate">{item.category}</Badge>
                      <p className="text-sm font-extrabold text-civic-950 sm:text-base">
                        {item.question}
                      </p>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-civic-800 transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h2>

                {isOpen && (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="border-t border-line/70 bg-surface/50 px-5 py-4 text-sm leading-relaxed text-ink-muted"
                  >
                    <p>{item.answer}</p>
                    {item.linkHref && item.linkLabel && (
                      <div className="mt-3">
                        <Link
                          href={item.linkHref}
                          className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-bold text-civic-800 hover:underline"
                        >
                          {item.linkLabel}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

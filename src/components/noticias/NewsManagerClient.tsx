"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Eye,
  Newspaper,
  Pencil,
  Plus,
  Save,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { NEWS_CATEGORIES } from "@/lib/news";
import { formatDateBR } from "@/lib/format";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FileUploadField } from "@/components/ui/FileUploadField";
import { Input } from "@/components/ui/Input";

export interface DashboardNewsItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  category: string;
  coverImageUrl: string | null;
  isFeatured: boolean;
  published: boolean;
  publishedAt: string;
  viewsCount: number;
  author: { id: string; name: string; role: string } | null;
}

interface NewsFormState {
  title: string;
  slug: string;
  summary: string;
  content: string;
  category: string;
  coverImageUrl: string | null;
  isFeatured: boolean;
  published: boolean;
  publishedAt: string;
}

function createEmptyForm(): NewsFormState {
  return {
    title: "",
    slug: "",
    summary: "",
    content: "",
    category: "Institucional",
    coverImageUrl: null,
    isFeatured: false,
    published: true,
    publishedAt: new Date().toISOString().slice(0, 10),
  };
}

export function NewsManagerClient({
  chamberName,
  initialNews,
}: {
  chamberName: string;
  initialNews: DashboardNewsItem[];
}) {
  const [items, setItems] = useState<DashboardNewsItem[]>(initialNews);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<NewsFormState>(createEmptyForm);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "info";
    title: string;
    message: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter]);

  function openCreate() {
    setEditingId(null);
    setForm(createEmptyForm());
    setShowForm(true);
    setFeedback(null);
  }

  function openEdit(item: DashboardNewsItem) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      content: item.content,
      category: item.category,
      coverImageUrl: item.coverImageUrl,
      isFeatured: item.isFeatured,
      published: item.published,
      publishedAt: item.publishedAt.slice(0, 10),
    });
    setShowForm(true);
    setFeedback(null);
  }

  async function reloadList() {
    const res = await fetch("/api/noticias", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { news?: DashboardNewsItem[] };
    if (Array.isArray(data.news)) {
      setItems(data.news);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      const endpoint = editingId ? `/api/noticias/${editingId}` : "/api/noticias";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          slug: form.slug.trim() || undefined,
          summary: form.summary,
          content: form.content,
          category: form.category,
          coverImageUrl: form.coverImageUrl?.trim() || null,
          isFeatured: form.isFeatured,
          published: form.published,
          publishedAt: form.publishedAt || undefined,
        }),
      });

      const payload = (await res.json()) as { error?: string; news?: DashboardNewsItem };
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Não foi possível salvar a notícia",
          message: payload.error || "Revise os campos informados e tente novamente.",
        });
        return;
      }

      await reloadList();
      setShowForm(false);
      setEditingId(null);
      setForm(createEmptyForm());
      setFeedback({
        variant: "success",
        title: editingId ? "Notícia atualizada" : "Notícia publicada",
        message:
          "O comunicado foi salvo na trilha de auditoria e já está refletido no portal desta Câmara.",
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Erro de comunicação",
        message: "Não foi possível conectar ao servidor para salvar a notícia.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePublished(item: DashboardNewsItem) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/noticias/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published: !item.published }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setFeedback({
          variant: "danger",
          title: "Erro ao alterar status",
          message: data.error || "Não foi possível alterar a visibilidade.",
        });
        return;
      }
      await reloadList();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item: DashboardNewsItem) {
    if (!window.confirm(`Deseja realmente excluir a notícia "${item.title}"?`)) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/noticias/${item.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setFeedback({
          variant: "danger",
          title: "Erro ao excluir notícia",
          message: data.error || "Não foi possível remover o comunicado.",
        });
        return;
      }
      await reloadList();
      setFeedback({
        variant: "info",
        title: "Notícia excluída",
        message: "O comunicado foi removido com registro na trilha de auditoria.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="navy" dot>
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            Comunicação Institucional • Isolado por Câmara
          </Badge>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
            Gestão de Notícias e Comunicados
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Publique avisos de sessões, audiências públicas e notícias oficiais da {chamberName}.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/noticias"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-surface-elevated px-4 py-2 text-xs font-bold text-civic-900 hover:bg-civic-50"
          >
            Ver página pública
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova Notícia
          </Button>
        </div>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {showForm && (
        <Card className="border-civic-200">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>
                {editingId ? "Editar Notícia / Comunicado" : "Publicar Nova Notícia / Comunicado"}
              </CardTitle>
              <CardDescription>
                Todas as publicações ficam isoladas nesta Câmara e registradas em AuditLog.
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Fechar formulário"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Título da Notícia"
                    required
                    minLength={5}
                    maxLength={200}
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  />
                </div>

                <div>
                  <label
                    htmlFor="news-category"
                    className="mb-1.5 block text-xs font-bold text-ink"
                  >
                    Categoria
                  </label>
                  <select
                    id="news-category"
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink focus:border-civic-600 focus:outline-none"
                  >
                    {NEWS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  label="Data de Publicação"
                  type="date"
                  value={form.publishedAt}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, publishedAt: e.target.value }))
                  }
                />

                <div className="sm:col-span-2">
                  <Input
                    label="Slug (opcional — gerado automaticamente a partir do título)"
                    placeholder="ex.: audiencia-publica-ldo-2027"
                    value={form.slug}
                    onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="news-summary" className="mb-1.5 block text-xs font-bold text-ink">
                  Resumo / Chamada (exibido na capa e na listagem)
                </label>
                <textarea
                  id="news-summary"
                  required
                  minLength={10}
                  maxLength={600}
                  rows={2}
                  value={form.summary}
                  onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface-elevated p-3.5 text-sm text-ink focus:border-civic-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="news-content" className="mb-1.5 block text-xs font-bold text-ink">
                  Texto Completo (separe parágrafos com linha em branco)
                </label>
                <textarea
                  id="news-content"
                  required
                  minLength={20}
                  maxLength={20000}
                  rows={7}
                  value={form.content}
                  onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface-elevated p-3.5 text-sm text-ink focus:border-civic-600 focus:outline-none"
                />
              </div>

              {/* Upload seguro de imagem de capa */}
              <div className="space-y-3 rounded-2xl border border-line bg-surface-muted/30 p-4">
                <FileUploadField
                  category="news-cover"
                  entityId={editingId ?? undefined}
                  label="Imagem de Capa (opcional — PNG, JPG ou WEBP até 3 MB)"
                  hint="Envie uma foto oficial da sessão, audiência ou sede da Câmara."
                  value={form.coverImageUrl}
                  onChange={(url) => setForm((prev) => ({ ...prev, coverImageUrl: url }))}
                />
                <Input
                  label="Ou URL direta da imagem de capa (opcional)"
                  placeholder="https://... ou /api/uploads/..."
                  value={form.coverImageUrl ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      coverImageUrl: e.target.value || null,
                    }))
                  }
                />
              </div>

              <div className="flex flex-wrap gap-6">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={form.published}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, published: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-line"
                  />
                  Publicar imediatamente no portal público
                </label>

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, isFeatured: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-line"
                  />
                  Marcar como destaque principal
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowForm(false)}
                  disabled={busy}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={busy}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {busy ? "Salvando..." : editingId ? "Salvar Alterações" : "Publicar Notícia"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Filtros */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-elevated p-4 shadow-card sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar notícia por título, resumo ou slug..."
            aria-label="Buscar notícias cadastradas"
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-sm text-ink"
          />
        </div>
        <select
          aria-label="Filtrar por categoria"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-line bg-surface px-3.5 text-sm font-medium text-ink"
        >
          <option value="ALL">Todas as categorias ({items.length})</option>
          {NEWS_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Notícias */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-ink-muted">
            Nenhuma notícia cadastrada para os filtros atuais.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card key={item.id} className="hover:shadow-elevated">
              <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={item.published ? "green" : "slate"} dot>
                      {item.published ? "Publicada" : "Rascunho"}
                    </Badge>
                    <Badge variant="navy">{item.category}</Badge>
                    {item.isFeatured && (
                      <Badge variant="yellow">
                        <Star className="h-3 w-3" aria-hidden="true" />
                        Destaque
                      </Badge>
                    )}
                    <span className="text-xs text-ink-muted tabular-nums">
                      {formatDateBR(item.publishedAt)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.viewsCount}
                    </span>
                  </div>

                  <h2 className="text-base font-extrabold text-civic-950">{item.title}</h2>
                  <p className="line-clamp-2 text-xs text-ink-muted">{item.summary}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {item.published && (
                    <Link
                      href={`/noticias/${item.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-civic-900 hover:bg-surface-muted"
                    >
                      Abrir
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleTogglePublished(item)}
                    disabled={busy}
                  >
                    {item.published ? "Despublicar" : "Publicar"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => openEdit(item)}
                    disabled={busy}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => handleDelete(item)}
                    disabled={busy}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Excluir
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

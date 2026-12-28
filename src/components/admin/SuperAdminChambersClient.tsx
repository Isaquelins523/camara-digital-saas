"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Server,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { formatDateBR, normalizeSearchText } from "@/lib/format";

export interface AdminChamberItem {
  id: string;
  slug: string;
  customDomain: string | null;
  name: string;
  officialName: string;
  cnpj: string;
  municipality: string;
  state: string;
  isActive: boolean;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  createdAt: string;
  _count: {
    users: number;
    councilors: number;
    propositions: number;
  };
}

interface SuperAdminChambersClientProps {
  initialChambers: AdminChamberItem[];
}

interface CreateFormState {
  name: string;
  officialName: string;
  cnpj: string;
  municipality: string;
  state: string;
  slug: string;
  customDomain: string;
  address: string;
  phone: string;
  email: string;
  dpoName: string;
  dpoEmail: string;
  councilorsCount: string;
  plenaryLatitude: string;
  plenaryLongitude: string;
  plenaryRadiusMeters: string;
  plenaryWifiCidrs: string;
  createDefaultCommittees: boolean;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
}

const INITIAL_CREATE_FORM: CreateFormState = {
  name: "",
  officialName: "",
  cnpj: "",
  municipality: "",
  state: "PI",
  slug: "",
  customDomain: "",
  address: "",
  phone: "",
  email: "",
  dpoName: "",
  dpoEmail: "",
  councilorsCount: "9",
  plenaryLatitude: "-5.8266",
  plenaryLongitude: "-42.7397",
  plenaryRadiusMeters: "150",
  plenaryWifiCidrs: "127.0.0.1/32, ::1/128, 192.168.10.0/24",
  createDefaultCommittees: true,
  adminName: "",
  adminEmail: "",
  adminPassword: "",
};

const VPS_PUBLIC_IPV4 = "189.12.84.250";
const CADDY_RELOAD_COMMAND =
  "docker exec fibran1-caddy caddy reload --config /etc/caddy/Caddyfile";

function toSlugSuggestion(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function buildCaddyfileSnippet(targetHost: string): string {
  return `${targetHost} {
\tencode zstd gzip

\treverse_proxy camara-web:3000 {
\t\tflush_interval -1
\t\theader_up Host {host}
\t\theader_up X-Forwarded-Host {host}
\t\theader_up X-Real-IP {remote_host}
\t\theader_up X-Forwarded-For {remote_host}
\t\theader_up X-Forwarded-Proto {scheme}
\t}

\theader {
\t\tX-Content-Type-Options "nosniff"
\t\tX-Frame-Options "SAMEORIGIN"
\t\tReferrer-Policy "strict-origin-when-cross-origin"
\t\tStrict-Transport-Security "max-age=31536000; includeSubDomains; preload"
\t\t-Server
\t}
}`;
}

export function SuperAdminChambersClient({
  initialChambers,
}: SuperAdminChambersClientProps) {
  const [chambers, setChambers] = useState<AdminChamberItem[]>(initialChambers);
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [createForm, setCreateForm] = useState<CreateFormState>(INITIAL_CREATE_FORM);

  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "info" | "warning";
    title: string;
    message: string;
  } | null>(null);

  const [editChamber, setEditChamber] = useState<AdminChamberItem | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    customDomain: "",
    primaryColor: "#0f2a4a",
    secondaryColor: "#047857",
    accentColor: "#b45309",
  });

  const [domainModalChamber, setDomainModalChamber] =
    useState<AdminChamberItem | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditChamber(null);
        setDomainModalChamber(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const kpis = useMemo(() => {
    const total = chambers.length;
    const active = chambers.filter((c) => c.isActive).length;
    const suspended = total - active;
    const totalUsers = chambers.reduce((sum, c) => sum + c._count.users, 0);
    return { total, active, suspended, totalUsers };
  }, [chambers]);

  const filteredChambers = useMemo(() => {
    const query = normalizeSearchText(searchTerm);
    if (!query) return chambers;
    return chambers.filter((c) => {
      const haystack = normalizeSearchText(
        `${c.name} ${c.officialName} ${c.municipality} ${c.state} ${c.slug} ${c.customDomain ?? ""} ${c.cnpj}`
      );
      return haystack.includes(query);
    });
  }, [chambers, searchTerm]);

  async function refreshChambers() {
    const response = await fetch("/api/admin/chambers", { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as { chambers?: AdminChamberItem[] };
    if (Array.isArray(data.chambers)) {
      setChambers(data.chambers);
    }
  }

  async function handleCopy(key: string, text: string) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        setTimeout(() => {
          setCopiedKey((current) => (current === key ? null : current));
        }, 2500);
      }
    } catch {
      setFeedback({
        variant: "warning",
        title: "Não foi possível copiar automaticamente",
        message: "Selecione o conteúdo manualmente e utilize Ctrl+C para copiar.",
      });
    }
  }

  function handleMunicipalityChange(value: string) {
    setCreateForm((prev) => ({
      ...prev,
      municipality: value,
      slug: slugManuallyEdited ? prev.slug : toSlugSuggestion(value),
    }));
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    const wifiCidrs = createForm.plenaryWifiCidrs
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      const response = await fetch("/api/admin/chambers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createForm.name,
          officialName: createForm.officialName,
          cnpj: createForm.cnpj,
          municipality: createForm.municipality,
          state: createForm.state,
          slug: createForm.slug,
          customDomain: createForm.customDomain.trim() || null,
          address: createForm.address,
          phone: createForm.phone,
          email: createForm.email,
          dpoName: createForm.dpoName,
          dpoEmail: createForm.dpoEmail,
          councilorsCount: Number(createForm.councilorsCount),
          plenaryLatitude: createForm.plenaryLatitude
            ? Number(createForm.plenaryLatitude)
            : undefined,
          plenaryLongitude: createForm.plenaryLongitude
            ? Number(createForm.plenaryLongitude)
            : undefined,
          plenaryRadiusMeters: createForm.plenaryRadiusMeters
            ? Number(createForm.plenaryRadiusMeters)
            : undefined,
          plenaryWifiCidrs: wifiCidrs.length > 0 ? wifiCidrs : undefined,
          createDefaultCommittees: createForm.createDefaultCommittees,
          adminUser: {
            name: createForm.adminName,
            email: createForm.adminEmail,
            password: createForm.adminPassword,
          },
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        chamber?: AdminChamberItem;
        adminUser?: { email: string };
        createdCommitteesCount?: number;
        createdCriteriaCount?: number;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao provisionar Câmara",
          message:
            payload.error ||
            "Não foi possível cadastrar a Câmara. Verifique os campos informados.",
        });
        return;
      }

      await refreshChambers();
      setCreateForm(INITIAL_CREATE_FORM);
      setSlugManuallyEdited(false);
      setShowCreateForm(false);
      setFeedback({
        variant: "success",
        title: "Câmara cadastrada e provisionada com sucesso",
        message: `Ambiente criado com ${payload.createdCommitteesCount ?? 0} comissões permanentes, ${payload.createdCriteriaCount ?? 30} critérios PNTP 2026 e administrador inicial (${payload.adminUser?.email ?? ""}).`,
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao tentar cadastrar a nova Câmara.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(chamber: AdminChamberItem) {
    setTogglingId(chamber.id);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/chambers/${chamber.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !chamber.isActive }),
      });

      const payload = (await response.json()) as {
        error?: string;
        chamber?: { isActive: boolean };
        revokedSessionsCount?: number;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Não foi possível alterar o status da Câmara",
          message: payload.error || "Operação não autorizada ou inválida.",
        });
        return;
      }

      const nextActive = payload.chamber?.isActive ?? !chamber.isActive;
      setChambers((prev) =>
        prev.map((item) =>
          item.id === chamber.id ? { ...item, isActive: nextActive } : item
        )
      );

      setFeedback({
        variant: nextActive ? "success" : "warning",
        title: nextActive ? "Câmara reativada" : "Câmara suspensa",
        message: nextActive
          ? `A Câmara "${chamber.name}" voltou a ficar ativa na plataforma.`
          : `A Câmara "${chamber.name}" foi suspensa. ${payload.revokedSessionsCount ?? 0} sessão(ões) ativa(s) foi(ram) revogada(s) imediatamente.`,
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao atualizar o status da Câmara.",
      });
    } finally {
      setTogglingId(null);
    }
  }

  function openEditModal(chamber: AdminChamberItem) {
    setEditChamber(chamber);
    setEditForm({
      name: chamber.name,
      customDomain: chamber.customDomain ?? "",
      primaryColor: chamber.primaryColor,
      secondaryColor: chamber.secondaryColor,
      accentColor: chamber.accentColor,
    });
  }

  async function handleEditSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editChamber) return;

    setBusy(true);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/chambers/${editChamber.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editForm.name,
          customDomain: editForm.customDomain.trim() || null,
          primaryColor: editForm.primaryColor,
          secondaryColor: editForm.secondaryColor,
          accentColor: editForm.accentColor,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        chamber?: AdminChamberItem;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao salvar alterações",
          message:
            payload.error || "Não foi possível atualizar os dados da Câmara.",
        });
        return;
      }

      if (payload.chamber) {
        const updated = payload.chamber;
        setChambers((prev) =>
          prev.map((item) =>
            item.id === editChamber.id
              ? {
                  ...item,
                  name: updated.name,
                  customDomain: updated.customDomain,
                  primaryColor: updated.primaryColor,
                  secondaryColor: updated.secondaryColor,
                  accentColor: updated.accentColor,
                }
              : item
          )
        );
      } else {
        await refreshChambers();
      }

      setEditChamber(null);
      setFeedback({
        variant: "success",
        title: "Câmara atualizada",
        message: `As informações de "${editForm.name}" foram salvas com sucesso.`,
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao tentar atualizar a Câmara.",
      });
    } finally {
      setBusy(false);
    }
  }

  const targetHost = domainModalChamber
    ? domainModalChamber.customDomain ||
      `${domainModalChamber.slug}.camara.fibran1.tech`
    : "";

  const caddySnippet = targetHost ? buildCaddyfileSnippet(targetHost) : "";

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy" dot>
              Super Administrador SaaS
            </Badge>
            <Badge variant="diamond">Multi-Câmara Isolado</Badge>
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
            Gestão SaaS — Câmaras Municipais
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Provisione novas Câmaras em 1 clique com Regimento, Comissões, 30 critérios
            PNTP 2026 e guia de DNS/Caddy para publicação em produção.
          </p>
        </div>

        <Button
          variant={showCreateForm ? "outline" : "primary"}
          onClick={() => setShowCreateForm((prev) => !prev)}
        >
          {showCreateForm ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              Fechar Cadastro
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Cadastrar Nova Câmara em 1 Clique
            </>
          )}
        </Button>
      </div>

      {/* Feedback global */}
      {feedback && (
        <AlertBanner variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* KPIs no topo */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Total de Câmaras
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                {kpis.total}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/80">
              <Building2 className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Câmaras Ativas
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-legislative-800 tabular-nums">
                {kpis.active}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/80">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Câmaras Suspensas
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-red-700 tabular-nums">
                {kpis.suspended}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-700 ring-1 ring-red-200/80">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Usuários na Plataforma
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-sky-800 tabular-nums">
                {kpis.totalUsers}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
              <Users className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Formulário "Cadastrar Nova Câmara em 1 Clique" */}
      {showCreateForm && (
        <Card className="border-civic-200">
          <CardHeader>
            <CardTitle>Cadastrar Nova Câmara em 1 Clique</CardTitle>
            <CardDescription>
              Provisiona em transação única o tenant, Regimento Interno, 30 critérios
              PNTP 2026, comissões permanentes e o primeiro Administrador da Câmara.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateSubmit} className="space-y-6">
              {/* Seção 1 */}
              <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/40 p-4 sm:p-5">
                <legend className="px-2 text-sm font-bold text-civic-950">
                  1. Identificação &amp; Domínio
                </legend>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Input
                    label="Nome Usual da Câmara"
                    required
                    placeholder="Ex.: Câmara Municipal de Tanque do Piauí"
                    value={createForm.name}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                  />
                  <Input
                    label="Nome Oficial Completo"
                    required
                    placeholder="Ex.: Poder Legislativo de Tanque do Piauí-PI"
                    value={createForm.officialName}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        officialName: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="CNPJ"
                    required
                    placeholder="00.000.000/0001-00"
                    value={createForm.cnpj}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, cnpj: e.target.value }))
                    }
                  />
                  <Input
                    label="Município"
                    required
                    placeholder="Ex.: Tanque do Piauí"
                    value={createForm.municipality}
                    onChange={(e) => handleMunicipalityChange(e.target.value)}
                  />
                  <Input
                    label="UF"
                    required
                    maxLength={2}
                    placeholder="PI"
                    value={createForm.state}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        state: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                  <Input
                    label="Slug (Identificador URL)"
                    required
                    placeholder="tanque-do-piaui"
                    hint="Apenas letras minúsculas, números e hífens."
                    value={createForm.slug}
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setCreateForm((prev) => ({
                        ...prev,
                        slug: e.target.value.toLowerCase(),
                      }));
                    }}
                  />
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Input
                      label="Domínio Personalizado (opcional)"
                      placeholder="Ex.: transparencia.camaratanque.pi.gov.br"
                      hint="Deixe em branco para usar apenas subdomínio ou configurar posteriormente no Caddy."
                      value={createForm.customDomain}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          customDomain: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
              </fieldset>

              {/* Seção 2 */}
              <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/40 p-4 sm:p-5">
                <legend className="px-2 text-sm font-bold text-civic-950">
                  2. Contatos, LGPD, Regimento &amp; GPS do Plenário
                </legend>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Input
                      label="Endereço da Sede"
                      required
                      placeholder="Rua Principal, nº 100, Centro"
                      value={createForm.address}
                      onChange={(e) =>
                        setCreateForm((prev) => ({ ...prev, address: e.target.value }))
                      }
                    />
                  </div>
                  <Input
                    label="Telefone Institucional"
                    required
                    placeholder="(89) 3400-0000"
                    value={createForm.phone}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                  />
                  <Input
                    label="E-mail Institucional"
                    type="email"
                    required
                    placeholder="contato@camara.pi.gov.br"
                    value={createForm.email}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, email: e.target.value }))
                    }
                  />
                  <Input
                    label="Nome do Encarregado (DPO / LGPD)"
                    required
                    placeholder="Responsável LGPD"
                    value={createForm.dpoName}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, dpoName: e.target.value }))
                    }
                  />
                  <Input
                    label="E-mail do DPO (LGPD)"
                    type="email"
                    required
                    placeholder="dpo@camara.pi.gov.br"
                    value={createForm.dpoEmail}
                    onChange={(e) =>
                      setCreateForm((prev) => ({ ...prev, dpoEmail: e.target.value }))
                    }
                  />
                  <Input
                    label="Nº de Vereadores"
                    type="number"
                    min={5}
                    max={55}
                    required
                    value={createForm.councilorsCount}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        councilorsCount: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Latitude do Plenário"
                    type="number"
                    step="any"
                    value={createForm.plenaryLatitude}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        plenaryLatitude: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Longitude do Plenário"
                    type="number"
                    step="any"
                    value={createForm.plenaryLongitude}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        plenaryLongitude: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Raio GPS (metros)"
                    type="number"
                    min={10}
                    max={5000}
                    value={createForm.plenaryRadiusMeters}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        plenaryRadiusMeters: e.target.value,
                      }))
                    }
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Redes Wi-Fi Autorizadas (CIDRs)"
                      hint="Separe múltiplos CIDRs por vírgula."
                      value={createForm.plenaryWifiCidrs}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          plenaryWifiCidrs: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-elevated px-4 py-2.5 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-line text-civic-900"
                    checked={createForm.createDefaultCommittees}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        createDefaultCommittees: e.target.checked,
                      }))
                    }
                  />
                  <span>
                    Criar 4 Comissões Permanentes padrão (CLJRF 1ª obrigatória, CFO,
                    COSPA e CESAS)
                  </span>
                </label>
              </fieldset>

              {/* Seção 3 */}
              <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/40 p-4 sm:p-5">
                <legend className="px-2 text-sm font-bold text-civic-950">
                  3. Primeiro Administrador da Câmara (CHAMBER_ADMIN)
                </legend>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label="Nome Completo"
                    required
                    placeholder="Nome do Administrador"
                    value={createForm.adminName}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        adminName: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="E-mail de Acesso"
                    type="email"
                    required
                    placeholder="admin@camara.pi.gov.br"
                    value={createForm.adminEmail}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        adminEmail: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Senha Inicial"
                    type="password"
                    required
                    minLength={8}
                    placeholder="Mínimo 8 caracteres"
                    value={createForm.adminPassword}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        adminPassword: e.target.value,
                      }))
                    }
                  />
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => setShowCreateForm(false)}
                  disabled={busy}
                >
                  Cancelar
                </Button>
                <Button type="submit" variant="secondary" disabled={busy}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {busy ? "Provisionando Câmara..." : "Provisionar Nova Câmara"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Barra de Busca e Lista */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Câmaras Cadastradas ({filteredChambers.length})</CardTitle>
            <CardDescription>
              Gerencie status de assinatura, domínios personalizados e cores
              institucionais de cada tenant.
            </CardDescription>
          </div>
          <div className="w-full sm:w-80">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Buscar Câmara por nome, município, slug ou domínio"
                placeholder="Buscar por nome, município ou slug..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated pl-10 pr-3.5 text-sm text-ink shadow-sm placeholder:text-slate-400 focus:border-civic-600 focus:ring-4 focus:ring-civic-600/15"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {filteredChambers.length === 0 ? (
            <AlertBanner variant="info" title="Nenhuma Câmara encontrada">
              Ajuste os termos da busca ou cadastre uma nova Câmara utilizando o botão
              acima.
            </AlertBanner>
          ) : (
            <>
              {/* Cards Mobile (< md) para zero overflow horizontal em 390px */}
              <div className="space-y-3 md:hidden">
                {filteredChambers.map((chamber) => (
                  <div
                    key={chamber.id}
                    className="space-y-3 rounded-2xl border border-line bg-surface-muted/30 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-ink">{chamber.name}</p>
                        <p className="text-xs text-ink-muted">
                          {chamber.municipality}-{chamber.state} • CNPJ {chamber.cnpj}
                        </p>
                      </div>
                      <Badge variant={chamber.isActive ? "green" : "red"} dot>
                        {chamber.isActive ? "Ativa" : "Suspensa"}
                      </Badge>
                    </div>

                    <div className="space-y-1 text-xs text-ink-muted">
                      <p className="break-all">
                        <span className="font-semibold text-ink">Slug:</span>{" "}
                        <code className="rounded bg-surface-muted px-1.5 py-0.5">
                          {chamber.slug}
                        </code>
                      </p>
                      <p className="break-all">
                        <span className="font-semibold text-ink">Domínio:</span>{" "}
                        {chamber.customDomain ?? (
                          <span className="italic">
                            {chamber.slug}.camara.fibran1.tech (sugerido)
                          </span>
                        )}
                      </p>
                      <p className="tabular-nums">
                        <span className="font-semibold text-ink">Totais:</span>{" "}
                        {chamber._count.users} usuários • {chamber._count.councilors}{" "}
                        vereadores • {chamber._count.propositions} proposições
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditModal(chamber)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDomainModalChamber(chamber)}
                      >
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        Domínio (DNS + Caddy)
                      </Button>
                      <Button
                        size="sm"
                        variant={chamber.isActive ? "danger" : "success"}
                        disabled={togglingId === chamber.id}
                        onClick={() => handleToggleActive(chamber)}
                      >
                        {chamber.isActive ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Suspender
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Ativar
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tabela Desktop (md+) */}
              <div className="hidden md:block">
                <DataTable caption="Câmaras Municipais cadastradas na plataforma SaaS">
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Câmara / Município</TableHeaderCell>
                      <TableHeaderCell>Slug &amp; Domínio</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Indicadores</TableHeaderCell>
                      <TableHeaderCell>Cadastro</TableHeaderCell>
                      <TableHeaderCell>Ações</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {filteredChambers.map((chamber) => (
                      <TableRow key={chamber.id}>
                        <TableCell>
                          <div className="space-y-0.5">
                            <p className="font-bold text-ink">{chamber.name}</p>
                            <p className="text-xs text-ink-muted">
                              {chamber.municipality}-{chamber.state} • {chamber.cnpj}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-xs">
                            <div>
                              <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-ink">
                                {chamber.slug}
                              </code>
                            </div>
                            <p className="break-all text-ink-muted">
                              {chamber.customDomain ? (
                                <span className="font-semibold text-civic-800">
                                  {chamber.customDomain}
                                </span>
                              ) : (
                                <span className="italic">Sem domínio próprio</span>
                              )}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={chamber.isActive ? "green" : "red"} dot>
                            {chamber.isActive ? "Ativa" : "Suspensa"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="space-y-0.5">
                            <p>{chamber._count.users} usuário(s)</p>
                            <p className="text-ink-muted">
                              {chamber._count.councilors} vereador(es) •{" "}
                              {chamber._count.propositions} prop.
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-ink-muted">
                          {formatDateBR(chamber.createdAt)}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(chamber)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Editar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDomainModalChamber(chamber)}
                            >
                              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                              Configurar Domínio
                            </Button>
                            <Button
                              size="sm"
                              variant={chamber.isActive ? "danger" : "success"}
                              disabled={togglingId === chamber.id}
                              onClick={() => handleToggleActive(chamber)}
                            >
                              {chamber.isActive ? (
                                <>
                                  <PauseCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Suspender
                                </>
                              ) : (
                                <>
                                  <PlayCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Ativar
                                </>
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </DataTable>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modal de Edição Rápida */}
      {editChamber && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-chamber-modal-title"
          onClick={() => setEditChamber(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface-elevated p-6 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2
                  id="edit-chamber-modal-title"
                  className="text-lg font-bold text-ink"
                >
                  Editar Câmara
                </h2>
                <p className="text-xs text-ink-muted">
                  Slug: <code>{editChamber.slug}</code>
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Fechar janela de edição"
                onClick={() => setEditChamber(null)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              <Input
                label="Nome da Câmara"
                required
                value={editForm.name}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, name: e.target.value }))
                }
              />
              <Input
                label="Domínio Personalizado"
                placeholder="Ex.: transparencia.camara.pi.gov.br"
                hint="Deixe em branco para remover o domínio personalizado."
                value={editForm.customDomain}
                onChange={(e) =>
                  setEditForm((prev) => ({
                    ...prev,
                    customDomain: e.target.value,
                  }))
                }
              />

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-primary-color"
                    className="block text-sm font-semibold text-ink"
                  >
                    Cor Primária
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="edit-primary-color"
                      type="color"
                      value={editForm.primaryColor}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          primaryColor: e.target.value,
                        }))
                      }
                      className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface-elevated p-1"
                    />
                    <input
                      type="text"
                      aria-label="Código hexadecimal da cor primária"
                      value={editForm.primaryColor}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          primaryColor: e.target.value,
                        }))
                      }
                      className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-2.5 font-mono text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-secondary-color"
                    className="block text-sm font-semibold text-ink"
                  >
                    Cor Secundária
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="edit-secondary-color"
                      type="color"
                      value={editForm.secondaryColor}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          secondaryColor: e.target.value,
                        }))
                      }
                      className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface-elevated p-1"
                    />
                    <input
                      type="text"
                      aria-label="Código hexadecimal da cor secundária"
                      value={editForm.secondaryColor}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          secondaryColor: e.target.value,
                        }))
                      }
                      className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-2.5 font-mono text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-accent-color"
                    className="block text-sm font-semibold text-ink"
                  >
                    Cor de Destaque
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="edit-accent-color"
                      type="color"
                      value={editForm.accentColor}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          accentColor: e.target.value,
                        }))
                      }
                      className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface-elevated p-1"
                    />
                    <input
                      type="text"
                      aria-label="Código hexadecimal da cor de destaque"
                      value={editForm.accentColor}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          accentColor: e.target.value,
                        }))
                      }
                      className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-2.5 font-mono text-xs text-ink"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setEditChamber(null)}
                  disabled={busy}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Salvando..." : "Salvar Alterações"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal "Configurar Domínio (DNS + Caddy VPS)" */}
      {domainModalChamber && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="domain-modal-title"
          onClick={() => setDomainModalChamber(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface-elevated p-6 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Server className="h-5 w-5 text-civic-800" aria-hidden="true" />
                  <h2 id="domain-modal-title" className="text-lg font-bold text-ink">
                    Configurar Domínio (DNS + Caddy VPS)
                  </h2>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {domainModalChamber.name} • Host alvo:{" "}
                  <code className="break-all font-semibold text-ink">{targetHost}</code>
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Fechar guia de DNS e Caddy"
                onClick={() => setDomainModalChamber(null)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="mt-4 space-y-5">
              {!domainModalChamber.customDomain && (
                <AlertBanner
                  variant="info"
                  title="Domínio personalizado ainda não configurado"
                >
                  Esta Câmara ainda não possui um domínio personalizado salvo. As
                  instruções abaixo utilizam o subdomínio provisório sugerido{" "}
                  <strong className="break-all">{targetHost}</strong>. Caso utilize
                  domínio próprio (ex.: <code>transparencia.camara.pi.gov.br</code>),
                  cadastre-o em &ldquo;Editar&rdquo;.
                </AlertBanner>
              )}

              {/* Passo 1: DNS Tipo A */}
              <div className="space-y-2 rounded-2xl border border-line bg-surface-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink">
                    1. Registro DNS no Provedor de Domínio
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopy("dns-ip", VPS_PUBLIC_IPV4)}
                  >
                    {copiedKey === "dns-ip" ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        IP Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiar IPv4
                      </>
                    )}
                  </Button>
                </div>
                <div className="grid gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-surface-elevated p-3">
                    <p className="text-ink-muted">Tipo</p>
                    <p className="mt-0.5 font-mono font-bold text-ink">A</p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-elevated p-3">
                    <p className="text-ink-muted">Host / Nome</p>
                    <p className="mt-0.5 break-all font-mono font-bold text-ink">
                      {targetHost}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-elevated p-3">
                    <p className="text-ink-muted">Valor (IPv4 da VPS)</p>
                    <p className="mt-0.5 font-mono font-bold text-ink">
                      {VPS_PUBLIC_IPV4}
                    </p>
                  </div>
                </div>
              </div>

              {/* Passo 2: Bloco Caddyfile */}
              <div className="space-y-2 rounded-2xl border border-line bg-surface-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink">
                    2. Bloco para adicionar ao Caddyfile (/opt/fibran1/infra/Caddyfile)
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopy("caddy-block", caddySnippet)}
                  >
                    {copiedKey === "caddy-block" ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiar Caddyfile
                      </>
                    )}
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-xl border border-line bg-civic-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                  <code>{caddySnippet}</code>
                </pre>
              </div>

              {/* Passo 3: Reload do Caddy */}
              <div className="space-y-2 rounded-2xl border border-line bg-surface-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink">
                    3. Recarregar Caddy sem Downtime na VPS
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopy("caddy-reload", CADDY_RELOAD_COMMAND)}
                  >
                    {copiedKey === "caddy-reload" ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiar Comando
                      </>
                    )}
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-xl border border-line bg-civic-950 p-3.5 font-mono text-xs text-emerald-300">
                  <code>{CADDY_RELOAD_COMMAND}</code>
                </pre>
              </div>

              <div aria-live="polite" className="sr-only">
                {copiedKey ? "Conteúdo copiado para a área de transferência." : ""}
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  onClick={() => setDomainModalChamber(null)}
                >
                  Concluir
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

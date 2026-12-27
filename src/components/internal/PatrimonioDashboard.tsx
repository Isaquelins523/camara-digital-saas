"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  Download,
  Package,
  Plus,
  Printer,
  QrCode,
  ScanLine,
  Trash2,
} from "lucide-react";
import type { AssetCategory, AssetCondition, AssetType, InventoryStatus } from "@prisma/client";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR, normalizeSearchText } from "@/lib/format";
import {
  ASSET_CATEGORIES,
  ASSET_CATEGORY_LABELS,
  ASSET_CONDITION_LABELS,
  ASSET_TYPE_LABELS,
  type InventoryScanStatus,
} from "@/lib/internal/assets";
import { QrSvgPreview } from "./QrSvgPreview";
import { QrCameraScanner } from "@/components/pwa/QrCameraScanner";

export interface SerializedAsset {
  id: string;
  tombamentoNumber: string;
  qrCodeToken: string;
  name: string;
  description: string | null;
  category: AssetCategory;
  assetType: AssetType;
  sector: string;
  responsibleName: string;
  acquisitionDate: string;
  acquisitionValue: number;
  usefulLifeMonths: number;
  residualValue: number;
  currentBookValue: number;
  condition: AssetCondition;
  invoiceNumber: string | null;
  disposalDate: string | null;
  disposalReason: string | null;
  disposalAct: string | null;
  isPublic: boolean;
  updatedAt: string;
}

export interface SerializedTransfer {
  id: string;
  assetId: string;
  trbNumber: string;
  fromSector: string;
  toSector: string;
  fromResponsible: string;
  toResponsible: string;
  reason: string;
  transferredAt: string;
  asset: {
    id: string;
    tombamentoNumber: string;
    name: string;
    condition: AssetCondition;
    qrCodeToken: string;
  };
}

export interface SerializedInventoryItem {
  id: string;
  campaignId: string;
  assetId: string;
  found: boolean;
  scanStatus: InventoryScanStatus;
  observedCondition: AssetCondition | null;
  notes: string | null;
  checkedAt: string;
  asset: {
    id: string;
    tombamentoNumber: string;
    qrCodeToken: string;
    name: string;
    sector: string;
    condition: AssetCondition;
  };
}

export interface SerializedInventoryCampaign {
  id: string;
  year: number;
  title: string;
  status: InventoryStatus;
  startedAt: string;
  endedAt: string | null;
  items: SerializedInventoryItem[];
}

interface PatrimonioDashboardProps {
  chamberName: string;
  chamberSlug: string;
  initialAssets: SerializedAsset[];
  initialTransfers: SerializedTransfer[];
  initialCampaigns: SerializedInventoryCampaign[];
}

function getConditionBadgeVariant(condition: AssetCondition) {
  switch (condition) {
    case "OTIMO":
    case "BOM":
      return "green" as const;
    case "REGULAR":
      return "yellow" as const;
    case "INSERVIVEL":
      return "orange" as const;
    case "BAIXADO":
      return "red" as const;
  }
}

export function PatrimonioDashboard({
  chamberName,
  chamberSlug,
  initialAssets,
  initialTransfers,
  initialCampaigns,
}: PatrimonioDashboardProps) {
  const [assets, setAssets] = useState<SerializedAsset[]>(initialAssets);
  const [transfers, setTransfers] = useState<SerializedTransfer[]>(initialTransfers);
  const [campaigns, setCampaigns] = useState<SerializedInventoryCampaign[]>(initialCampaigns);

  const [activeTab, setActiveTab] = useState<"bens" | "trb" | "inventario">("bens");
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "info";
    title: string;
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Filtros
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("");
  const [filterType, setFilterType] = useState<string>("");
  const [filterCondition, setFilterCondition] = useState<string>("");

  // Modal Etiqueta QR / TRB / Baixa
  const [qrModalAsset, setQrModalAsset] = useState<SerializedAsset | null>(null);
  const [transferModalAsset, setTransferModalAsset] = useState<SerializedAsset | null>(null);
  const [disposeModalAsset, setDisposeModalAsset] = useState<SerializedAsset | null>(null);

  // Formulário Novo Bem
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newAsset, setNewAsset] = useState({
    tombamentoNumber: "",
    name: "",
    description: "",
    category: "EQUIPAMENTO" as AssetCategory,
    assetType: "MOVEL" as AssetType,
    sector: "",
    responsibleName: "",
    acquisitionDate: new Date().toISOString().slice(0, 10),
    acquisitionValue: "",
    residualValue: "0",
    usefulLifeMonths: "60",
    condition: "BOM" as AssetCondition,
    invoiceNumber: "",
    isPublic: true,
  });

  // Formulário TRB
  const [trbForm, setTrbForm] = useState({
    toSector: "",
    toResponsible: "",
    reason: "",
  });

  // Formulário Baixa
  const [disposeForm, setDisposeForm] = useState({
    disposalReason: "",
    disposalAct: "",
  });

  // Formulário Inventário
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    initialCampaigns.find((c) => c.status === "OPEN")?.id ?? initialCampaigns[0]?.id ?? ""
  );
  const [newCampaignTitle, setNewCampaignTitle] = useState("");
  const [scanForm, setScanForm] = useState({
    qrOrTag: "",
    status: "FOUND" as InventoryScanStatus,
    observedCondition: "BOM" as AssetCondition,
    notes: "",
  });
  const [cameraScanOpen, setCameraScanOpen] = useState(false);

  const filteredAssets = useMemo(() => {
    const norm = searchQuery ? normalizeSearchText(searchQuery) : "";
    return assets.filter((asset) => {
      if (filterCategory && asset.category !== filterCategory) return false;
      if (filterType && asset.assetType !== filterType) return false;
      if (filterCondition && asset.condition !== filterCondition) return false;
      if (norm) {
        const hay = normalizeSearchText(
          `${asset.tombamentoNumber} ${asset.qrCodeToken} ${asset.name} ${asset.sector} ${asset.responsibleName}`
        );
        if (!hay.includes(norm)) return false;
      }
      return true;
    });
  }, [assets, searchQuery, filterCategory, filterType, filterCondition]);

  const kpis = useMemo(() => {
    const active = assets.filter((a) => a.condition !== "BAIXADO");
    const disposed = assets.filter((a) => a.condition === "BAIXADO");
    const acquisitionTotal = assets.reduce((sum, a) => sum + a.acquisitionValue, 0);
    const bookTotal = active.reduce((sum, a) => sum + a.currentBookValue, 0);
    return {
      total: assets.length,
      activeCount: active.length,
      disposedCount: disposed.length,
      acquisitionTotal,
      bookTotal,
    };
  }, [assets]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) ?? null,
    [campaigns, selectedCampaignId]
  );

  async function refreshAll() {
    const [assetsRes, transfersRes, invRes] = await Promise.all([
      fetch(`/api/patrimonio/assets?chamber=${encodeURIComponent(chamberSlug)}`),
      fetch(`/api/patrimonio/transfers?chamber=${encodeURIComponent(chamberSlug)}`),
      fetch(`/api/patrimonio/inventory?chamber=${encodeURIComponent(chamberSlug)}`),
    ]);

    if (assetsRes.ok) {
      const data = await assetsRes.json();
      setAssets(data.assets ?? []);
    }
    if (transfersRes.ok) {
      const data = await transfersRes.json();
      setTransfers(data.transfers ?? []);
    }
    if (invRes.ok) {
      const data = await invRes.json();
      const nextCampaigns: SerializedInventoryCampaign[] = data.campaigns ?? [];
      setCampaigns(nextCampaigns);
      if (!selectedCampaignId && nextCampaigns[0]) {
        setSelectedCampaignId(nextCampaigns[0].id);
      }
    }
  }

  async function handleCreateAsset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/patrimonio/assets?chamber=${encodeURIComponent(chamberSlug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newAsset,
          acquisitionValue: Number(newAsset.acquisitionValue),
          residualValue: Number(newAsset.residualValue || 0),
          usefulLifeMonths: Number(newAsset.usefulLifeMonths || 60),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao cadastrar bem",
          message: data.error || "Não foi possível cadastrar o bem patrimonial.",
        });
        return;
      }

      setFeedback({
        variant: "success",
        title: "Bem patrimonial cadastrado",
        message: `Tombamento ${data.asset.tombamentoNumber} registrado com QR Code ${data.asset.qrCodeToken}.`,
      });
      setShowCreateForm(false);
      setNewAsset({
        tombamentoNumber: "",
        name: "",
        description: "",
        category: "EQUIPAMENTO",
        assetType: "MOVEL",
        sector: "",
        responsibleName: "",
        acquisitionDate: new Date().toISOString().slice(0, 10),
        acquisitionValue: "",
        residualValue: "0",
        usefulLifeMonths: "60",
        condition: "BOM",
        invoiceNumber: "",
        isPublic: true,
      });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleRunDepreciation() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/patrimonio/assets/depreciate?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao calcular depreciação",
          message: data.error || "Falha ao executar depreciação linear MCASP.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: "Depreciação Linear MCASP atualizada",
        message: `${data.updatedCount} bem(ns) ativo(s) recalculado(s) com registro na Trilha de Auditoria.`,
      });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferModalAsset) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/patrimonio/transfers?chamber=${encodeURIComponent(chamberSlug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId: transferModalAsset.id,
          toSector: trbForm.toSector,
          toResponsible: trbForm.toResponsible,
          reason: trbForm.reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Transferência bloqueada",
          message: data.error || "Não foi possível emitir o TRB.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: `TRB ${data.transfer.trbNumber} emitido`,
        message: `Bem ${transferModalAsset.tombamentoNumber} transferido para ${trbForm.toSector} (${trbForm.toResponsible}).`,
      });
      setTransferModalAsset(null);
      setTrbForm({ toSector: "", toResponsible: "", reason: "" });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleDisposeAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!disposeModalAsset) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/patrimonio/assets/${disposeModalAsset.id}/dispose?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(disposeForm),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Falha na baixa patrimonial",
          message: data.error || "Não foi possível baixar o bem.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: "Baixa patrimonial concluída",
        message: `Bem ${disposeModalAsset.tombamentoNumber} baixado conforme ato ${disposeForm.disposalAct}.`,
      });
      setDisposeModalAsset(null);
      setDisposeForm({ disposalReason: "", disposalAct: "" });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!newCampaignTitle.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/patrimonio/inventory?chamber=${encodeURIComponent(chamberSlug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: new Date().getUTCFullYear(),
          title: newCampaignTitle.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao criar campanha",
          message: data.error || "Não foi possível iniciar campanha de inventário.",
        });
        return;
      }
      setNewCampaignTitle("");
      setSelectedCampaignId(data.campaign.id);
      setFeedback({
        variant: "success",
        title: "Campanha de inventário aberta",
        message: `Campanha "${data.campaign.title}" pronta para leitura de QR Codes.`,
      });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleScanItem(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCampaignId || !scanForm.qrOrTag.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const inputVal = scanForm.qrOrTag.trim();
      const payload = inputVal.toUpperCase().startsWith("QR-")
        ? { qrCodeToken: inputVal }
        : { tombamentoNumber: inputVal };

      const res = await fetch(
        `/api/patrimonio/inventory/scan?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            campaignId: selectedCampaignId,
            ...payload,
            status: scanForm.status,
            observedCondition:
              scanForm.status === "NOT_FOUND" ? null : scanForm.observedCondition,
            notes: scanForm.notes || null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Falha na conferência QR",
          message: data.error || "Não foi possível registrar o item no inventário.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: "Item conferido no inventário",
        message: `${data.item.asset.tombamentoNumber} — ${data.item.asset.name} (${data.item.scanStatus}).`,
      });
      setScanForm((prev) => ({ ...prev, qrOrTag: "", notes: "" }));
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleConcludeCampaign(campaignId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/patrimonio/inventory?chamber=${encodeURIComponent(chamberSlug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId, status: "CONCLUDED" }),
      });
      if (res.ok) {
        setFeedback({
          variant: "success",
          title: "Inventário encerrado",
          message: "Campanha de inventário concluída e auditada.",
        });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  const exportQuery = new URLSearchParams({
    chamber: chamberSlug,
    ...(searchQuery ? { q: searchQuery } : {}),
    ...(filterCategory ? { category: filterCategory } : {}),
    ...(filterType ? { assetType: filterType } : {}),
    ...(filterCondition ? { condition: filterCondition } : {}),
  }).toString();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy">Patrimônio &amp; Almoxarifado</Badge>
            <Badge variant="green">Integrado à Transparência</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Controle de Patrimônio — {chamberName}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Etiquetas QR Code, Depreciação Linear (MCASP/NBC T SP), Termos de Responsabilidade (TRB),
            Inventário e Baixa Patrimonial auditada.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={handleRunDepreciation}
            disabled={busy}
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            Recalcular Depreciação MCASP
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setActiveTab("bens");
              setShowCreateForm((prev) => !prev);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {showCreateForm ? "Fechar Formulário" : "Novo Bem Patrimonial"}
          </Button>
        </div>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Bens Cadastrados
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                {kpis.activeCount} ativos
              </p>
              <p className="text-xs text-ink-muted tabular-nums">{kpis.disposedCount} baixado(s)</p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/80">
              <Package className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Valor de Aquisição
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-ink tabular-nums">
                {formatCurrencyBRL(kpis.acquisitionTotal)}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Valor Contábil Atual
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-legislative-800 tabular-nums">
                {formatCurrencyBRL(kpis.bookTotal)}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
              <Calculator className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                TRBs Emitidos
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-amber-800 tabular-nums">
                {transfers.length}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
              <ArrowLeftRight className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Navegação por Abas */}
      <div className="rounded-2xl border border-line bg-surface-elevated p-1.5 shadow-card">
        <div
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible"
          role="tablist"
          aria-label="Seções do Controle de Patrimônio"
        >
          <Button
            role="tab"
            aria-selected={activeTab === "bens"}
            variant={activeTab === "bens" ? "primary" : "ghost"}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setActiveTab("bens")}
          >
            <Package className="h-4 w-4" aria-hidden="true" />
            Bens &amp; Etiquetas QR ({assets.length})
          </Button>
          <Button
            role="tab"
            aria-selected={activeTab === "trb"}
            variant={activeTab === "trb" ? "primary" : "ghost"}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setActiveTab("trb")}
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            Transferências &amp; TRB ({transfers.length})
          </Button>
          <Button
            role="tab"
            aria-selected={activeTab === "inventario"}
            variant={activeTab === "inventario" ? "primary" : "ghost"}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setActiveTab("inventario")}
          >
            <ScanLine className="h-4 w-4" aria-hidden="true" />
            Inventário via QR Code ({campaigns.length})
          </Button>
        </div>
      </div>

      {/* ABA 1: BENS PATRIMONIAIS */}
      {activeTab === "bens" && (
        <div className="space-y-6">
          {showCreateForm && (
            <Card>
              <CardHeader>
                <CardTitle>Cadastrar Novo Bem Patrimonial</CardTitle>
                <CardDescription>
                  O token QR determinístico e a depreciação linear inicial são calculados automaticamente.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateAsset} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Input
                    label="Tombamento *"
                    placeholder="Ex: CMAP-0049"
                    value={newAsset.tombamentoNumber}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, tombamentoNumber: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Descrição do Bem *"
                    placeholder="Ex: Impressora Multifuncional Laser"
                    value={newAsset.name}
                    onChange={(e) => setNewAsset((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                  <div className="space-y-1.5">
                    <label htmlFor="asset-type-select" className="block text-sm font-semibold text-ink">
                      Tipo Patrimonial
                    </label>
                    <select
                      id="asset-type-select"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={newAsset.assetType}
                      onChange={(e) =>
                        setNewAsset((p) => ({ ...p, assetType: e.target.value as AssetType }))
                      }
                    >
                      <option value="MOVEL">Bem Móvel</option>
                      <option value="IMOVEL">Bem Imóvel</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="asset-category-select" className="block text-sm font-semibold text-ink">
                      Categoria
                    </label>
                    <select
                      id="asset-category-select"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={newAsset.category}
                      onChange={(e) =>
                        setNewAsset((p) => ({
                          ...p,
                          category: e.target.value as AssetCategory,
                        }))
                      }
                    >
                      {ASSET_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {ASSET_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Input
                    label="Setor de Localização *"
                    placeholder="Ex: Secretaria Legislativa"
                    value={newAsset.sector}
                    onChange={(e) => setNewAsset((p) => ({ ...p, sector: e.target.value }))}
                    required
                  />
                  <Input
                    label="Responsável pela Guarda *"
                    placeholder="Ex: Ana Cláudia Ribeiro"
                    value={newAsset.responsibleName}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, responsibleName: e.target.value }))
                    }
                    required
                  />

                  <Input
                    label="Data de Aquisição *"
                    type="date"
                    value={newAsset.acquisitionDate}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, acquisitionDate: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Valor de Aquisição (R$) *"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={newAsset.acquisitionValue}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, acquisitionValue: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Valor Residual (R$)"
                    type="number"
                    step="0.01"
                    min="0"
                    value={newAsset.residualValue}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, residualValue: e.target.value }))
                    }
                  />
                  <Input
                    label="Vida Útil (meses) *"
                    type="number"
                    min="1"
                    max="1200"
                    value={newAsset.usefulLifeMonths}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, usefulLifeMonths: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Nota Fiscal"
                    placeholder="Ex: NF-12345"
                    value={newAsset.invoiceNumber}
                    onChange={(e) =>
                      setNewAsset((p) => ({ ...p, invoiceNumber: e.target.value }))
                    }
                  />

                  <div className="flex items-end gap-2">
                    <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={newAsset.isPublic}
                        onChange={(e) =>
                          setNewAsset((p) => ({ ...p, isPublic: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-line"
                      />
                      Publicar no Portal da Transparência
                    </label>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-2">
                    <Button variant="outline" onClick={() => setShowCreateForm(false)}>
                      Cancelar
                    </Button>
                    <Button type="submit" variant="primary" disabled={busy}>
                      Salvar Bem Patrimonial
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Filtros e Exportação */}
          <Card>
            <CardContent className="pt-5">
              <div className="grid gap-3 md:grid-cols-5">
                <div className="md:col-span-2">
                  <Input
                    label="Buscar bem, tombamento, QR ou responsável"
                    placeholder="Digite CMAP-0042, Plenário, Smart TV..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="filter-type" className="block text-sm font-semibold text-ink">
                    Tipo
                  </label>
                  <select
                    id="filter-type"
                    className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value)}
                  >
                    <option value="">Todos</option>
                    <option value="MOVEL">Móvel</option>
                    <option value="IMOVEL">Imóvel</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="filter-category" className="block text-sm font-semibold text-ink">
                    Categoria
                  </label>
                  <select
                    id="filter-category"
                    className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                  >
                    <option value="">Todas</option>
                    {ASSET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {ASSET_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="filter-condition" className="block text-sm font-semibold text-ink">
                    Situação
                  </label>
                  <select
                    id="filter-condition"
                    className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                    value={filterCondition}
                    onChange={(e) => setFilterCondition(e.target.value)}
                  >
                    <option value="">Todas</option>
                    <option value="OTIMO">Ótimo</option>
                    <option value="BOM">Bom</option>
                    <option value="REGULAR">Regular</option>
                    <option value="INSERVIVEL">Inservível</option>
                    <option value="BAIXADO">Baixado</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
                <p className="text-xs text-ink-muted">
                  Exibindo <strong>{filteredAssets.length}</strong> de {assets.length} bens
                </p>
                <div className="flex flex-wrap gap-2">
                  {(["csv", "xlsx", "json", "pdf"] as const).map((fmt) => (
                    <a
                      key={fmt}
                      href={`/api/patrimonio/assets?format=${fmt}&${exportQuery}`}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {fmt.toUpperCase()}
                    </a>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Tabela de Bens */}
          <DataTable caption="Relação de Bens Patrimoniais da Câmara Municipal">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Tombamento / QR</TableHeaderCell>
                <TableHeaderCell>Descrição &amp; Tipo</TableHeaderCell>
                <TableHeaderCell>Setor &amp; Responsável</TableHeaderCell>
                <TableHeaderCell>Aquisição / Contábil</TableHeaderCell>
                <TableHeaderCell>Situação</TableHeaderCell>
                <TableHeaderCell>Ações</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredAssets.map((asset) => (
                <TableRow key={asset.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="shrink-0 rounded border border-line bg-white p-1">
                        <QrSvgPreview
                          value={asset.qrCodeToken}
                          size={44}
                          title={`QR ${asset.tombamentoNumber}`}
                        />
                      </div>
                      <div>
                        <p className="font-mono text-xs font-bold text-civic-950">
                          {asset.tombamentoNumber}
                        </p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {asset.qrCodeToken}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <p className="font-semibold text-ink">{asset.name}</p>
                    <p className="text-xs text-ink-muted">
                      {ASSET_TYPE_LABELS[asset.assetType]} • {ASSET_CATEGORY_LABELS[asset.category]} •{" "}
                      {asset.isPublic ? "Público" : "Restrito"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-ink">{asset.sector}</p>
                    <p className="text-xs text-ink-muted">{asset.responsibleName}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-semibold text-legislative-800">
                      {formatCurrencyBRL(asset.currentBookValue)}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Aquis.: {formatCurrencyBRL(asset.acquisitionValue)} ({formatDateBR(asset.acquisitionDate)})
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getConditionBadgeVariant(asset.condition)}>
                      {ASSET_CONDITION_LABELS[asset.condition]}
                    </Badge>
                    {asset.condition === "BAIXADO" && asset.disposalAct && (
                      <p className="mt-1 text-[11px] text-red-800">Ato: {asset.disposalAct}</p>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setQrModalAsset(asset)}
                        aria-label={`Etiqueta QR de ${asset.tombamentoNumber}`}
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        Etiqueta
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={asset.condition === "BAIXADO"}
                        onClick={() => {
                          setTransferModalAsset(asset);
                          setTrbForm({ toSector: "", toResponsible: "", reason: "" });
                        }}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                        TRB
                      </Button>
                      {asset.condition !== "BAIXADO" && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setDisposeModalAsset(asset);
                            setDisposeForm({ disposalReason: "", disposalAct: "" });
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Baixa
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredAssets.length === 0 && (
                <TableRow>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    Nenhum bem patrimonial encontrado para os filtros aplicados.
                  </td>
                </TableRow>
              )}
            </TableBody>
          </DataTable>
        </div>
      )}

      {/* ABA 2: TRANSFERÊNCIAS & TRB */}
      {activeTab === "trb" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-muted">
              Histórico de Termos de Responsabilidade de Bens (TRB) emitidos na Câmara.
            </p>
            <div className="flex flex-wrap gap-2">
              {(["csv", "xlsx", "json", "pdf"] as const).map((fmt) => (
                <a
                  key={fmt}
                  href={`/api/patrimonio/transfers?format=${fmt}&chamber=${encodeURIComponent(chamberSlug)}`}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar TRBs ({fmt.toUpperCase()})
                </a>
              ))}
            </div>
          </div>

          <DataTable caption="Termos de Responsabilidade de Bens Emitidos">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Nº TRB</TableHeaderCell>
                <TableHeaderCell>Bem Patrimonial</TableHeaderCell>
                <TableHeaderCell>Origem</TableHeaderCell>
                <TableHeaderCell>Destino</TableHeaderCell>
                <TableHeaderCell>Data</TableHeaderCell>
                <TableHeaderCell>Imprimir / Exportar</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {transfers.map((trb) => (
                <TableRow key={trb.id}>
                  <TableCell>
                    <Badge variant="navy" className="font-mono">
                      {trb.trbNumber}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <p className="font-mono text-xs font-bold">{trb.asset.tombamentoNumber}</p>
                    <p className="text-xs text-ink-muted">{trb.asset.name}</p>
                  </TableCell>
                  <TableCell>
                    <p className="text-xs font-medium">{trb.fromSector}</p>
                    <p className="text-xs text-ink-muted">{trb.fromResponsible}</p>
                  </TableCell>
                  <TableCell>
                    <p className="text-xs font-semibold text-legislative-800">{trb.toSector}</p>
                    <p className="text-xs text-ink-muted">{trb.toResponsible}</p>
                  </TableCell>
                  <TableCell className="text-xs">{formatDateTimeBR(trb.transferredAt)}</TableCell>
                  <TableCell>
                    <a
                      href={`/api/patrimonio/transfers/${trb.id}/export?format=pdf&chamber=${encodeURIComponent(chamberSlug)}`}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      PDF TRB
                    </a>
                  </TableCell>
                </TableRow>
              ))}
              {transfers.length === 0 && (
                <TableRow>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    Nenhum Termo de Responsabilidade emitido até o momento.
                  </td>
                </TableRow>
              )}
            </TableBody>
          </DataTable>
        </div>
      )}

      {/* ABA 3: INVENTÁRIO VIA QR CODE */}
      {activeTab === "inventario" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Nova Campanha de Inventário</CardTitle>
                <CardDescription>
                  Abra um levantamento anual ou setorial para conferência via QR Code.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateCampaign} className="space-y-3">
                  <Input
                    label="Título da Campanha"
                    placeholder="Ex: Inventário Geral 2º Semestre 2026"
                    value={newCampaignTitle}
                    onChange={(e) => setNewCampaignTitle(e.target.value)}
                    required
                  />
                  <Button type="submit" variant="primary" disabled={busy}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Abrir Campanha
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ScanLine className="h-5 w-5 text-legislative-700" aria-hidden="true" />
                  Leitor / Conferência por QR Code ou Tombamento
                </CardTitle>
                <CardDescription>
                  Informe o token QR (ex: QR-ANGICAL-PI-CMAP-0042) ou número de tombamento.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleScanItem} className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="campaign-select" className="block text-sm font-semibold text-ink">
                      Campanha Selecionada
                    </label>
                    <select
                      id="campaign-select"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={selectedCampaignId}
                      onChange={(e) => setSelectedCampaignId(e.target.value)}
                    >
                      <option value="">Selecione uma campanha...</option>
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.status === "OPEN" ? "Aberta" : "Encerrada"})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Input
                      label="Token QR ou Tombamento *"
                      placeholder="QR-ANGICAL-PI-CMAP-0042 ou CMAP-0042"
                      value={scanForm.qrOrTag}
                      onChange={(e) =>
                        setScanForm((p) => ({ ...p, qrOrTag: e.target.value }))
                      }
                      required
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setCameraScanOpen(true)}
                    >
                      <QrCode className="h-4 w-4" aria-hidden="true" />
                      Ler Etiqueta QR com a Câmera
                    </Button>
                  </div>

                  {cameraScanOpen && (
                    <div className="sm:col-span-2">
                      <QrCameraScanner
                        title="Ler Etiqueta Patrimonial (QR Code)"
                        helperText="Aponte a câmera traseira para a etiqueta QR colada no bem."
                        onScan={(code) => {
                          setCameraScanOpen(false);
                          setScanForm((p) => ({ ...p, qrOrTag: code }));
                        }}
                        onClose={() => setCameraScanOpen(false)}
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="scan-status" className="block text-sm font-semibold text-ink">
                      Resultado da Conferência
                    </label>
                    <select
                      id="scan-status"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={scanForm.status}
                      onChange={(e) =>
                        setScanForm((p) => ({
                          ...p,
                          status: e.target.value as InventoryScanStatus,
                        }))
                      }
                    >
                      <option value="FOUND">Localizado</option>
                      <option value="DIVERGENT">Divergente</option>
                      <option value="NOT_FOUND">Não Localizado</option>
                    </select>
                  </div>

                  {scanForm.status !== "NOT_FOUND" && (
                    <div className="space-y-1.5">
                      <label htmlFor="scan-condition" className="block text-sm font-semibold text-ink">
                        Estado Observado
                      </label>
                      <select
                        id="scan-condition"
                        className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                        value={scanForm.observedCondition}
                        onChange={(e) =>
                          setScanForm((p) => ({
                            ...p,
                            observedCondition: e.target.value as AssetCondition,
                          }))
                        }
                      >
                        <option value="OTIMO">Ótimo</option>
                        <option value="BOM">Bom</option>
                        <option value="REGULAR">Regular</option>
                        <option value="INSERVIVEL">Inservível</option>
                      </select>
                    </div>
                  )}

                  <Input
                    label="Observações"
                    placeholder="Ex: Etiqueta íntegra no Plenário"
                    value={scanForm.notes}
                    onChange={(e) => setScanForm((p) => ({ ...p, notes: e.target.value }))}
                  />

                  <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={busy || !selectedCampaign || selectedCampaign.status !== "OPEN"}
                    >
                      <ScanLine className="h-4 w-4" aria-hidden="true" />
                      Registrar Conferência QR
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          {selectedCampaign && (
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{selectedCampaign.title}</CardTitle>
                  <CardDescription>
                    Iniciada em {formatDateBR(selectedCampaign.startedAt)} •{" "}
                    {selectedCampaign.items.length} bem(ns) conferido(s)
                  </CardDescription>
                </div>
                {selectedCampaign.status === "OPEN" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handleConcludeCampaign(selectedCampaign.id)}
                  >
                    Encerrar Campanha
                  </Button>
                ) : (
                  <Badge variant="slate">Encerrada</Badge>
                )}
              </CardHeader>
              <CardContent>
                <DataTable caption="Itens Conferidos na Campanha de Inventário">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Tombamento</TableHeaderCell>
                      <TableHeaderCell>Bem</TableHeaderCell>
                      <TableHeaderCell>Situação Conferência</TableHeaderCell>
                      <TableHeaderCell>Estado Observado</TableHeaderCell>
                      <TableHeaderCell>Observações</TableHeaderCell>
                      <TableHeaderCell>Data/Hora</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {selectedCampaign.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs font-bold">
                          {item.asset.tombamentoNumber}
                        </TableCell>
                        <TableCell className="text-xs font-medium">{item.asset.name}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              item.scanStatus === "FOUND"
                                ? "green"
                                : item.scanStatus === "DIVERGENT"
                                ? "orange"
                                : "red"
                            }
                          >
                            {item.scanStatus === "FOUND"
                              ? "Localizado"
                              : item.scanStatus === "DIVERGENT"
                              ? "Divergente"
                              : "Não Localizado"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {item.observedCondition
                            ? ASSET_CONDITION_LABELS[item.observedCondition]
                            : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-ink-muted">
                          {item.notes ?? "—"}
                        </TableCell>
                        <TableCell className="text-xs">
                          {formatDateTimeBR(item.checkedAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {selectedCampaign.items.length === 0 && (
                      <TableRow>
                        <td colSpan={6} className="px-4 py-6 text-center text-ink-muted">
                          Nenhum bem conferido nesta campanha ainda.
                        </td>
                      </TableRow>
                    )}
                  </TableBody>
                </DataTable>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* MODAL ETIQUETA QR CODE IMPRIMÍVEL */}
      {qrModalAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
        >
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle id="qr-modal-title">Etiqueta Patrimonial QR Code</CardTitle>
              <CardDescription>{chamberName}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-4 text-center">
              <div className="rounded-xl border-2 border-civic-900 bg-white p-4">
                <QrSvgPreview
                  value={qrModalAsset.qrCodeToken}
                  size={200}
                  title={`Etiqueta QR ${qrModalAsset.tombamentoNumber}`}
                />
                <p className="mt-2 font-mono text-sm font-extrabold text-civic-950">
                  {qrModalAsset.tombamentoNumber}
                </p>
                <p className="font-mono text-[11px] text-slate-600">{qrModalAsset.qrCodeToken}</p>
              </div>
              <div className="w-full rounded-lg bg-surface-muted/70 p-3 text-left text-xs space-y-1">
                <p className="font-bold text-ink">{qrModalAsset.name}</p>
                <p className="text-ink-muted">Setor: {qrModalAsset.sector}</p>
                <p className="text-ink-muted">Responsável: {qrModalAsset.responsibleName}</p>
              </div>
              <div className="flex w-full justify-end gap-2">
                <Button variant="outline" onClick={() => setQrModalAsset(null)}>
                  Fechar
                </Button>
                <Button variant="primary" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Imprimir Etiqueta
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL TRANSFERÊNCIA / TRB */}
      {transferModalAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trb-modal-title"
        >
          <Card className="w-full max-w-lg">
            <CardHeader>
              <CardTitle id="trb-modal-title">
                Emitir TRB — {transferModalAsset.tombamentoNumber}
              </CardTitle>
              <CardDescription>
                Origem atual: {transferModalAsset.sector} • {transferModalAsset.responsibleName}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateTransfer} className="space-y-4">
                <Input
                  label="Setor de Destino *"
                  placeholder="Ex: Procuradoria Jurídica"
                  value={trbForm.toSector}
                  onChange={(e) => setTrbForm((p) => ({ ...p, toSector: e.target.value }))}
                  required
                />
                <Input
                  label="Novo Responsável *"
                  placeholder="Ex: Nome do servidor responsável"
                  value={trbForm.toResponsible}
                  onChange={(e) => setTrbForm((p) => ({ ...p, toResponsible: e.target.value }))}
                  required
                />
                <Input
                  label="Justificativa / Motivo *"
                  placeholder="Ex: Remanejamento interno autorizado pela Presidência"
                  value={trbForm.reason}
                  onChange={(e) => setTrbForm((p) => ({ ...p, reason: e.target.value }))}
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setTransferModalAsset(null)}>
                    Cancelar
                  </Button>
                  <Button type="submit" variant="primary" disabled={busy}>
                    Emitir TRB e Transferir
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL BAIXA PATRIMONIAL */}
      {disposeModalAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispose-modal-title"
        >
          <Card className="w-full max-w-lg">
            <CardHeader>
              <CardTitle id="dispose-modal-title" className="flex items-center gap-2 text-red-800">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                Baixa Patrimonial — {disposeModalAsset.tombamentoNumber}
              </CardTitle>
              <CardDescription>{disposeModalAsset.name}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDisposeAsset} className="space-y-4">
                <Input
                  label="Número do Laudo Técnico, Portaria ou BO *"
                  placeholder="Ex: Laudo Comissão nº 004/2026 ou BO 1234/2026"
                  value={disposeForm.disposalAct}
                  onChange={(e) =>
                    setDisposeForm((p) => ({ ...p, disposalAct: e.target.value }))
                  }
                  required
                />
                <Input
                  label="Motivo Detalhado da Baixa *"
                  placeholder="Ex: Equipamento inservível sem possibilidade de reparo econômico"
                  value={disposeForm.disposalReason}
                  onChange={(e) =>
                    setDisposeForm((p) => ({ ...p, disposalReason: e.target.value }))
                  }
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setDisposeModalAsset(null)}>
                    Cancelar
                  </Button>
                  <Button type="submit" variant="danger" disabled={busy}>
                    Confirmar Baixa Definitiva
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Fuel,
  Plus,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import type { AlertSeverity, FuelAlertType, FuelType, VehicleStatus } from "@prisma/client";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { FileUploadField } from "@/components/ui/FileUploadField";
import { Input } from "@/components/ui/Input";
import {
  DataTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR } from "@/lib/format";
import { labelContractStatus, labelPtBr } from "@/lib/labels";
import {
  FUEL_ALERT_TYPE_LABELS,
  FUEL_TYPE_LABELS,
  VEHICLE_STATUS_LABELS,
  type ContractFuelBalance,
} from "@/lib/internal/fleet";

export interface SerializedVehicle {
  id: string;
  plate: string;
  brand: string;
  model: string;
  year: number;
  fuelType: FuelType;
  tankCapacityLiters: number;
  expectedMinKmPerLiter: number;
  expectedMaxKmPerLiter: number;
  currentOdometerKm: number;
  monthlyQuotaLiters: number;
  monthlyConsumedLiters: number;
  department: string;
  status: VehicleStatus;
  isPublic: boolean;
}

export interface SerializedDriver {
  id: string;
  name: string;
  cpfMasked: string;
  cnhNumber: string;
  cnhCategory: string;
  cnhExpiresAt: string;
  isActive: boolean;
  isCnhExpired: boolean;
}

export interface SerializedFuelLog {
  id: string;
  vehicleId: string;
  driverId: string;
  contractId: string | null;
  requisitionNumber: string;
  stationName: string;
  fuelType: FuelType;
  liters: number;
  unitPrice: number;
  totalValue: number;
  odometerKm: number;
  previousOdometerKm: number | null;
  distanceKm: number | null;
  calculatedKmPerLiter: number | null;
  fueledAt: string;
  hasAnomaly: boolean;
  odometerPhotoUrl: string | null;
  vehicle: { id: string; plate: string; brand: string; model: string };
  driver: { id: string; name: string; cnhNumber: string };
  contract: { id: string; contractNumber: string; supplierName: string } | null;
}

export interface SerializedFuelAlert {
  id: string;
  fuelLogId: string;
  vehicleId: string;
  alertType: FuelAlertType;
  severity: AlertSeverity;
  description: string;
  resolved: boolean;
  resolvedNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  vehicle: { id: string; plate: string; brand: string; model: string };
  fuelLog: {
    id: string;
    requisitionNumber: string;
    liters: number;
    totalValue: number;
    odometerKm: number;
    calculatedKmPerLiter: number | null;
    fueledAt: string;
  };
}

interface CombustivelDashboardProps {
  chamberName: string;
  chamberSlug: string;
  initialVehicles: SerializedVehicle[];
  initialDrivers: SerializedDriver[];
  initialContracts: ContractFuelBalance[];
  initialLogs: SerializedFuelLog[];
  initialAlerts: SerializedFuelAlert[];
}

function getVehicleBadgeVariant(status: VehicleStatus) {
  switch (status) {
    case "ACTIVE":
      return "green" as const;
    case "MAINTENANCE":
      return "orange" as const;
    case "INACTIVE":
      return "red" as const;
  }
}

export function CombustivelDashboard({
  chamberName,
  chamberSlug,
  initialVehicles,
  initialDrivers,
  initialContracts,
  initialLogs,
  initialAlerts,
}: CombustivelDashboardProps) {
  const [vehicles, setVehicles] = useState<SerializedVehicle[]>(initialVehicles);
  const [drivers, setDrivers] = useState<SerializedDriver[]>(initialDrivers);
  const [contracts, setContracts] = useState<ContractFuelBalance[]>(initialContracts);
  const [logs, setLogs] = useState<SerializedFuelLog[]>(initialLogs);
  const [alerts, setAlerts] = useState<SerializedFuelAlert[]>(initialAlerts);

  const [activeTab, setActiveTab] = useState<"abastecimento" | "frota" | "alertas">(
    "abastecimento"
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "warning";
    title: string;
    message: string;
  } | null>(null);

  const defaultFuelContract =
    initialContracts.find(
      (c) =>
        (c.status === "ACTIVE" || c.status === "ADDENDUM") &&
        (c.contractNumber.toUpperCase().includes("COMB") ||
          c.object.toLowerCase().includes("combust"))
    ) ?? initialContracts.find((c) => c.status === "ACTIVE" || c.status === "ADDENDUM");

  // Form Abastecimento
  const [fuelForm, setFuelForm] = useState({
    vehicleId: initialVehicles.find((v) => v.status === "ACTIVE")?.id ?? "",
    driverId: initialDrivers.find((d) => d.isActive && !d.isCnhExpired)?.id ?? "",
    contractId: defaultFuelContract?.contractId ?? "",
    stationName: "Auto Posto Angicalense Ltda",
    fuelType: "GASOLINA" as FuelType,
    liters: "",
    unitPrice: "6.25",
    odometerKm: "",
    invoiceNumber: "",
    odometerPhotoUrl: null as string | null,
  });

  // Form Novo Veículo
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({
    plate: "",
    brand: "",
    model: "",
    year: String(new Date().getUTCFullYear()),
    fuelType: "FLEX" as FuelType,
    tankCapacityLiters: "50",
    expectedMinKmPerLiter: "9.5",
    expectedMaxKmPerLiter: "15.0",
    currentOdometerKm: "0",
    monthlyQuotaLiters: "250",
    department: "",
    status: "ACTIVE" as VehicleStatus,
    isPublic: true,
  });

  // Form Novo Motorista
  const [showDriverForm, setShowDriverForm] = useState(false);
  const [driverForm, setDriverForm] = useState({
    name: "",
    cpf: "",
    cnhNumber: "",
    cnhCategory: "B",
    cnhExpiresAt: "2029-12-31",
  });

  // Resolução de Alertas
  const [resolveAlertId, setResolveAlertId] = useState<string | null>(null);
  const [resolvedNote, setResolvedNote] = useState("");

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === fuelForm.vehicleId) ?? null,
    [vehicles, fuelForm.vehicleId]
  );

  const selectedContract = useMemo(
    () => contracts.find((c) => c.contractId === fuelForm.contractId) ?? null,
    [contracts, fuelForm.contractId]
  );

  const estimatedTotalValue = useMemo(() => {
    const l = Number(fuelForm.liters);
    const p = Number(fuelForm.unitPrice);
    if (!Number.isFinite(l) || !Number.isFinite(p) || l <= 0 || p <= 0) return 0;
    return Number((l * p).toFixed(2));
  }, [fuelForm.liters, fuelForm.unitPrice]);

  const kpis = useMemo(() => {
    const activeVehicles = vehicles.filter((v) => v.status === "ACTIVE").length;
    const validDrivers = drivers.filter((d) => d.isActive && !d.isCnhExpired).length;
    const openAlerts = alerts.filter((a) => !a.resolved).length;
    const totalContractBalance = contracts
      .filter((c) => c.status === "ACTIVE" || c.status === "ADDENDUM")
      .reduce((acc, c) => acc + c.remainingBalance, 0);
    return {
      activeVehicles,
      validDrivers,
      openAlerts,
      totalContractBalance,
    };
  }, [vehicles, drivers, alerts, contracts]);

  async function refreshAll() {
    const [vehRes, drvRes, logsRes, alertsRes] = await Promise.all([
      fetch(`/api/combustivel/vehicles?chamber=${encodeURIComponent(chamberSlug)}`),
      fetch(`/api/combustivel/drivers?chamber=${encodeURIComponent(chamberSlug)}`),
      fetch(`/api/combustivel/logs?chamber=${encodeURIComponent(chamberSlug)}`),
      fetch(`/api/combustivel/alerts?chamber=${encodeURIComponent(chamberSlug)}`),
    ]);

    if (vehRes.ok) {
      const data = await vehRes.json();
      setVehicles(data.vehicles ?? []);
    }
    if (drvRes.ok) {
      const data = await drvRes.json();
      setDrivers(data.drivers ?? []);
    }
    if (logsRes.ok) {
      const data = await logsRes.json();
      setLogs(data.logs ?? []);
      setContracts(data.contracts ?? []);
    }
    if (alertsRes.ok) {
      const data = await alertsRes.json();
      setAlerts(data.alerts ?? []);
    }
  }

  async function handleRegisterFuelLog(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/combustivel/logs?chamber=${encodeURIComponent(chamberSlug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: fuelForm.vehicleId,
          driverId: fuelForm.driverId,
          contractId: fuelForm.contractId || null,
          stationName: fuelForm.stationName,
          fuelType: fuelForm.fuelType,
          liters: Number(fuelForm.liters),
          unitPrice: Number(fuelForm.unitPrice),
          odometerKm: Number(fuelForm.odometerKm),
          invoiceNumber: fuelForm.invoiceNumber || null,
          odometerPhotoUrl: fuelForm.odometerPhotoUrl?.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title:
            res.status === 422
              ? "Bloqueio Antifraude (422) — Regressão de Hodômetro Auditada"
              : "Abastecimento Bloqueado",
          message: data.error || "Não foi possível registrar o abastecimento.",
        });
        return;
      }

      const alertCount = data.alerts?.length ?? 0;
      setFeedback({
        variant: alertCount > 0 ? "warning" : "success",
        title:
          alertCount > 0
            ? `Abastecimento registrado com ${alertCount} alerta(s) antifraude`
            : "Abastecimento registrado com sucesso",
        message: `Requisição ${data.fuelLog.requisitionNumber} • Consumo apurado: ${
          data.fuelLog.calculatedKmPerLiter ?? "—"
        } km/L.`,
      });
      setFuelForm((p) => ({
        ...p,
        liters: "",
        odometerKm: "",
        invoiceNumber: "",
        odometerPhotoUrl: null,
      }));
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateVehicle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/combustivel/vehicles?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...vehicleForm,
            year: Number(vehicleForm.year),
            tankCapacityLiters: Number(vehicleForm.tankCapacityLiters),
            expectedMinKmPerLiter: Number(vehicleForm.expectedMinKmPerLiter),
            expectedMaxKmPerLiter: Number(vehicleForm.expectedMaxKmPerLiter),
            currentOdometerKm: Number(vehicleForm.currentOdometerKm),
            monthlyQuotaLiters: Number(vehicleForm.monthlyQuotaLiters),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao cadastrar veículo",
          message: data.error || "Não foi possível salvar o veículo.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: "Veículo cadastrado",
        message: `Placa ${data.vehicle.plate} adicionada à frota oficial.`,
      });
      setShowVehicleForm(false);
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateVehicleStatus(vehicleId: string, status: VehicleStatus) {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/combustivel/vehicles/${vehicleId}?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        }
      );
      if (res.ok) {
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDriver(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/combustivel/drivers?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(driverForm),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao cadastrar motorista",
          message: data.error || "Não foi possível cadastrar o motorista.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: "Motorista cadastrado",
        message: `${data.driver.name} habilitado com CPF mascarado (LGPD).`,
      });
      setShowDriverForm(false);
      setDriverForm({ name: "", cpf: "", cnhNumber: "", cnhCategory: "B", cnhExpiresAt: "2029-12-31" });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleDriverActive(driver: SerializedDriver) {
    setBusy(true);
    try {
      await fetch(
        `/api/combustivel/drivers/${driver.id}?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !driver.isActive }),
        }
      );
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveAlert(e: React.FormEvent) {
    e.preventDefault();
    if (!resolveAlertId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/combustivel/alerts/${resolveAlertId}?chamber=${encodeURIComponent(chamberSlug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolvedNote }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          variant: "danger",
          title: "Falha ao resolver alerta",
          message: data.error || "Não foi possível concluir a resolução.",
        });
        return;
      }
      setFeedback({
        variant: "success",
        title: "Alerta resolvido com sincronização PNTP",
        message: `Alerta encerrado (${data.resolvedPntpNotifications} notificação(ões) do Controle Interno sincronizada(s)).`,
      });
      setResolveAlertId(null);
      setResolvedNote("");
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy">Controle de Frota &amp; Combustível</Badge>
            <Badge variant="green">Integrado à Transparência</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Combustível &amp; Frota Oficial — {chamberName}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Trava de hodômetro, validação de CNH e segregação de funções, saldo contratual em tempo
            real e alertas automáticos de consumo (km/L).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["csv", "xlsx", "json", "pdf"] as const).map((fmt) => (
            <a
              key={fmt}
              href={`/api/combustivel/logs?format=${fmt}&chamber=${encodeURIComponent(chamberSlug)}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar ({fmt.toUpperCase()})
            </a>
          ))}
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
                Veículos Ativos
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                {kpis.activeVehicles} / {vehicles.length}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/80">
              <Car className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Motoristas Habilitados
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-legislative-800 tabular-nums">
                {kpis.validDrivers} / {drivers.length}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/80">
              <UserCheck className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Saldo Contratos Ativos
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-emerald-800 tabular-nums">
                {formatCurrencyBRL(kpis.totalContractBalance)}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Alertas Antifraude
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-red-700 tabular-nums">
                {kpis.openAlerts}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Abas */}
      <div className="rounded-2xl border border-line bg-surface-elevated p-1.5 shadow-card">
        <div
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible"
          role="tablist"
          aria-label="Seções de Combustível e Frota"
        >
          <Button
            role="tab"
            aria-selected={activeTab === "abastecimento"}
            variant={activeTab === "abastecimento" ? "primary" : "ghost"}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setActiveTab("abastecimento")}
          >
            <Fuel className="h-4 w-4" aria-hidden="true" />
            Abastecimentos &amp; Contratos ({logs.length})
          </Button>
          <Button
            role="tab"
            aria-selected={activeTab === "frota"}
            variant={activeTab === "frota" ? "primary" : "ghost"}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setActiveTab("frota")}
          >
            <Car className="h-4 w-4" aria-hidden="true" />
            Veículos &amp; Motoristas ({vehicles.length} / {drivers.length})
          </Button>
          <Button
            role="tab"
            aria-selected={activeTab === "alertas"}
            variant={activeTab === "alertas" ? "primary" : "ghost"}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setActiveTab("alertas")}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Alertas Antifraude ({kpis.openAlerts} abertos)
          </Button>
        </div>
      </div>

      {/* ABA 1: ABASTECIMENTO & CONTRATOS */}
      {activeTab === "abastecimento" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">
                  Registrar Abastecimento (Validação Antifraude)
                </CardTitle>
                <CardDescription>
                  Bloqueia regressão de hodômetro (422), veículo inativo/manutenção, CNH vencida e
                  autoautorização do gestor.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRegisterFuelLog} className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="fuel-vehicle" className="block text-sm font-semibold text-ink">
                      Veículo Oficial *
                    </label>
                    <select
                      id="fuel-vehicle"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={fuelForm.vehicleId}
                      onChange={(e) => setFuelForm((p) => ({ ...p, vehicleId: e.target.value }))}
                      required
                    >
                      <option value="">Selecione um veículo...</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plate} — {v.brand} {v.model} ({VEHICLE_STATUS_LABELS[v.status]}, {v.currentOdometerKm} km)
                        </option>
                      ))}
                    </select>
                    {selectedVehicle && (
                      <p className="text-xs text-ink-muted">
                        Hodômetro atual: <strong>{selectedVehicle.currentOdometerKm} km</strong> • Tanque:{" "}
                        {selectedVehicle.tankCapacityLiters} L • Faixa:{" "}
                        {selectedVehicle.expectedMinKmPerLiter}–{selectedVehicle.expectedMaxKmPerLiter} km/L
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="fuel-driver" className="block text-sm font-semibold text-ink">
                      Motorista *
                    </label>
                    <select
                      id="fuel-driver"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={fuelForm.driverId}
                      onChange={(e) => setFuelForm((p) => ({ ...p, driverId: e.target.value }))}
                      required
                    >
                      <option value="">Selecione um motorista...</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} (CNH {d.cnhCategory} —{" "}
                          {d.isCnhExpired ? "VENCIDA" : `val. ${formatDateBR(d.cnhExpiresAt)}`})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="fuel-contract" className="block text-sm font-semibold text-ink">
                      Contrato Vinculado
                    </label>
                    <select
                      id="fuel-contract"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={fuelForm.contractId}
                      onChange={(e) => setFuelForm((p) => ({ ...p, contractId: e.target.value }))}
                    >
                      <option value="">Sem vínculo direto</option>
                      {contracts.map((c) => (
                        <option key={c.contractId} value={c.contractId}>
                          {c.contractNumber} — {c.supplierName} (Saldo:{" "}
                          {formatCurrencyBRL(c.remainingBalance)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <Input
                    label="Posto Credenciado *"
                    value={fuelForm.stationName}
                    onChange={(e) =>
                      setFuelForm((p) => ({ ...p, stationName: e.target.value }))
                    }
                    required
                  />

                  <div className="space-y-1.5">
                    <label htmlFor="fuel-type" className="block text-sm font-semibold text-ink">
                      Combustível
                    </label>
                    <select
                      id="fuel-type"
                      className="block min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 py-2 text-sm text-ink"
                      value={fuelForm.fuelType}
                      onChange={(e) =>
                        setFuelForm((p) => ({ ...p, fuelType: e.target.value as FuelType }))
                      }
                    >
                      <option value="GASOLINA">Gasolina</option>
                      <option value="ETANOL">Etanol</option>
                      <option value="DIESEL">Diesel</option>
                      <option value="FLEX">Flex</option>
                    </select>
                  </div>

                  <Input
                    label="Hodômetro (km) *"
                    type="number"
                    min={selectedVehicle ? selectedVehicle.currentOdometerKm + 1 : 1}
                    placeholder={
                      selectedVehicle
                        ? `Acima de ${selectedVehicle.currentOdometerKm} km`
                        : "Ex: 29050"
                    }
                    value={fuelForm.odometerKm}
                    onChange={(e) => setFuelForm((p) => ({ ...p, odometerKm: e.target.value }))}
                    required
                  />

                  <Input
                    label="Quantidade (Litros) *"
                    type="number"
                    step="0.01"
                    min="0.1"
                    value={fuelForm.liters}
                    onChange={(e) => setFuelForm((p) => ({ ...p, liters: e.target.value }))}
                    required
                  />

                  <Input
                    label="Preço Unitário (R$/L) *"
                    type="number"
                    step="0.001"
                    min="0.01"
                    value={fuelForm.unitPrice}
                    onChange={(e) => setFuelForm((p) => ({ ...p, unitPrice: e.target.value }))}
                    required
                  />

                  <Input
                    label="Nota / Cupom Fiscal"
                    placeholder="Ex: NFC-e 90881"
                    value={fuelForm.invoiceNumber}
                    onChange={(e) =>
                      setFuelForm((p) => ({ ...p, invoiceNumber: e.target.value }))
                    }
                  />

                  <div className="flex flex-col justify-center rounded-lg bg-surface-muted/70 px-3 py-2 text-xs">
                    <span className="text-ink-muted">Valor Calculado / Saldo Pós-Lançamento</span>
                    <span className="font-bold text-civic-950">
                      {formatCurrencyBRL(estimatedTotalValue)}
                      {selectedContract
                        ? ` • Saldo prev.: ${formatCurrencyBRL(
                            selectedContract.remainingBalance - estimatedTotalValue
                          )}`
                        : ""}
                    </span>
                  </div>

                  <div className="sm:col-span-2">
                    <FileUploadField
                      category="fuel-receipt"
                      label="Foto do Hodômetro / Cupom Fiscal (opcional)"
                      hint="Acesso restrito a gestores de frota autenticados nesta Câmara (LGPD)."
                      previewVariant="document"
                      disabled={busy}
                      value={fuelForm.odometerPhotoUrl}
                      onChange={(url) =>
                        setFuelForm((p) => ({ ...p, odometerPhotoUrl: url }))
                      }
                    />
                  </div>

                  <div className="sm:col-span-2 flex justify-end">
                    <Button type="submit" variant="primary" disabled={busy}>
                      <Fuel className="h-4 w-4" aria-hidden="true" />
                      Autorizar e Registrar Abastecimento
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Saldos de Contratos (Frota)</CardTitle>
                <CardDescription>
                  Abatimento automático a cada abastecimento vinculado.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {contracts.map((contract) => (
                  <div
                    key={contract.contractId}
                    className="rounded-lg border border-line bg-surface-muted/40 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-civic-950">
                        {contract.contractNumber}
                      </span>
                      <Badge variant={contract.status === "ACTIVE" ? "green" : "slate"}>
                        {labelContractStatus(contract.status)}
                      </Badge>
                    </div>
                    <p className="font-medium text-ink">{contract.supplierName}</p>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <span className="text-ink-muted block">Total</span>
                        <span className="font-semibold">{formatCurrencyBRL(contract.totalValue)}</span>
                      </div>
                      <div>
                        <span className="text-ink-muted block">Consumido</span>
                        <span className="font-semibold text-amber-800">
                          {formatCurrencyBRL(contract.consumedValue)}
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-muted block">Saldo</span>
                        <span className="font-bold text-emerald-800">
                          {formatCurrencyBRL(contract.remainingBalance)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
                {contracts.length === 0 && (
                  <p className="text-xs text-ink-muted">Nenhum contrato cadastrado nesta Câmara.</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Tabela Histórico de Abastecimentos */}
          <DataTable caption="Histórico de Abastecimentos da Frota">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Requisição / Data</TableHeaderCell>
                <TableHeaderCell>Veículo &amp; Motorista</TableHeaderCell>
                <TableHeaderCell>Posto / Contrato</TableHeaderCell>
                <TableHeaderCell>Litros / Valor</TableHeaderCell>
                <TableHeaderCell>Hodômetro / km/L</TableHeaderCell>
                <TableHeaderCell>Comprovante</TableHeaderCell>
                <TableHeaderCell>Auditoria</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {logs.map((log) => {
                const receiptSrc = log.odometerPhotoUrl?.trim() || null;
                const receiptIsPdf = receiptSrc
                  ? receiptSrc.split("?")[0]?.toLowerCase().endsWith(".pdf")
                  : false;
                return (
                  <TableRow key={log.id}>
                    <TableCell>
                      <p className="font-mono text-xs font-bold text-civic-950">
                        {log.requisitionNumber}
                      </p>
                      <p className="text-xs text-ink-muted">{formatDateTimeBR(log.fueledAt)}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-bold text-ink">
                        {log.vehicle.plate} • {log.vehicle.model}
                      </p>
                      <p className="text-xs text-ink-muted">{log.driver.name}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-medium text-ink">{log.stationName}</p>
                      <p className="text-xs text-ink-muted">
                        {log.contract?.contractNumber ?? "Sem contrato vinculado"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-bold text-ink">
                        {log.liters.toFixed(2)} L ({FUEL_TYPE_LABELS[log.fuelType]})
                      </p>
                      <p className="text-xs text-legislative-800">
                        {formatCurrencyBRL(log.totalValue)}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="text-xs font-medium text-ink">
                        {log.odometerKm} km{" "}
                        {log.distanceKm !== null ? `(+${log.distanceKm} km)` : ""}
                      </p>
                      <p className="text-xs font-semibold text-ink-muted">
                        {log.calculatedKmPerLiter !== null
                          ? `${log.calculatedKmPerLiter.toFixed(2)} km/L`
                          : "—"}
                      </p>
                    </TableCell>
                    <TableCell>
                      {receiptSrc ? (
                        receiptIsPdf ? (
                          <a
                            href={receiptSrc}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-civic-200 bg-civic-50 px-2.5 py-1 text-xs font-semibold text-civic-900 hover:bg-civic-100"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Abrir PDF</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <a
                            href={receiptSrc}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-elevated p-1 pr-2.5 text-xs font-semibold text-civic-900 hover:bg-surface-muted"
                          >
                            <Image
                              src={receiptSrc}
                              alt={`Comprovante do abastecimento ${log.requisitionNumber}`}
                              width={32}
                              height={32}
                              unoptimized
                              className="h-8 w-8 rounded object-cover"
                            />
                            <span>Ver foto</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {log.hasAnomaly ? (
                        <Badge variant="red">Anomalia Detectada</Badge>
                      ) : (
                        <Badge variant="green">Regular</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {logs.length === 0 && (
                <TableRow>
                  <td colSpan={7} className="px-4 py-8 text-center text-ink-muted">
                    Nenhum abastecimento registrado até o momento.
                  </td>
                </TableRow>
              )}
            </TableBody>
          </DataTable>
        </div>
      )}

      {/* ABA 2: FROTA & MOTORISTAS */}
      {activeTab === "frota" && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="text-lg font-bold text-civic-950">Veículos Oficiais</h2>
            <Button variant="primary" onClick={() => setShowVehicleForm((p) => !p)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showVehicleForm ? "Fechar" : "Novo Veículo"}
            </Button>
          </div>

          {showVehicleForm && (
            <Card>
              <CardContent className="pt-5">
                <form onSubmit={handleCreateVehicle} className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Placa *"
                    placeholder="ABC-1D23"
                    value={vehicleForm.plate}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, plate: e.target.value }))}
                    required
                  />
                  <Input
                    label="Marca *"
                    value={vehicleForm.brand}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, brand: e.target.value }))}
                    required
                  />
                  <Input
                    label="Modelo *"
                    value={vehicleForm.model}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, model: e.target.value }))}
                    required
                  />
                  <Input
                    label="Departamento *"
                    value={vehicleForm.department}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, department: e.target.value }))}
                    required
                  />
                  <Input
                    label="Tanque (L) *"
                    type="number"
                    step="0.5"
                    value={vehicleForm.tankCapacityLiters}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, tankCapacityLiters: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Cota Mensal (L) *"
                    type="number"
                    step="1"
                    value={vehicleForm.monthlyQuotaLiters}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, monthlyQuotaLiters: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Mín. km/L *"
                    type="number"
                    step="0.1"
                    value={vehicleForm.expectedMinKmPerLiter}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, expectedMinKmPerLiter: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Máx. km/L *"
                    type="number"
                    step="0.1"
                    value={vehicleForm.expectedMaxKmPerLiter}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, expectedMaxKmPerLiter: e.target.value }))
                    }
                    required
                  />
                  <Input
                    label="Hodômetro Inicial *"
                    type="number"
                    value={vehicleForm.currentOdometerKm}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, currentOdometerKm: e.target.value }))
                    }
                    required
                  />
                  <div className="sm:col-span-3 flex justify-end">
                    <Button type="submit" variant="primary" disabled={busy}>
                      Salvar Veículo
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <DataTable caption="Frota Oficial da Câmara Municipal">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Placa / Veículo</TableHeaderCell>
                <TableHeaderCell>Setor</TableHeaderCell>
                <TableHeaderCell>Hodômetro</TableHeaderCell>
                <TableHeaderCell>Cota Mensal</TableHeaderCell>
                <TableHeaderCell>Faixa Esperada</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vehicles.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <p className="font-mono text-xs font-bold text-civic-950">{v.plate}</p>
                    <p className="text-xs text-ink-muted">
                      {v.brand} {v.model} ({v.year})
                    </p>
                  </TableCell>
                  <TableCell className="text-xs">{v.department}</TableCell>
                  <TableCell className="text-xs font-semibold">{v.currentOdometerKm} km</TableCell>
                  <TableCell className="text-xs">
                    <strong>{v.monthlyConsumedLiters.toFixed(1)}</strong> / {v.monthlyQuotaLiters} L
                  </TableCell>
                  <TableCell className="text-xs">
                    {v.expectedMinKmPerLiter}–{v.expectedMaxKmPerLiter} km/L
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={getVehicleBadgeVariant(v.status)}>
                        {VEHICLE_STATUS_LABELS[v.status]}
                      </Badge>
                      <select
                        aria-label={`Alterar status do veículo ${v.plate}`}
                        className="rounded border border-line bg-surface-elevated px-2 py-1 text-xs"
                        value={v.status}
                        disabled={busy}
                        onChange={(e) =>
                          handleUpdateVehicleStatus(v.id, e.target.value as VehicleStatus)
                        }
                      >
                        <option value="ACTIVE">Ativo</option>
                        <option value="MAINTENANCE">Manutenção</option>
                        <option value="INACTIVE">Inativo</option>
                      </select>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </DataTable>

          <div className="flex flex-wrap justify-between gap-2 pt-2">
            <h2 className="text-lg font-bold text-civic-950">Motoristas Cadastrados</h2>
            <Button variant="primary" onClick={() => setShowDriverForm((p) => !p)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showDriverForm ? "Fechar" : "Novo Motorista"}
            </Button>
          </div>

          {showDriverForm && (
            <Card>
              <CardContent className="pt-5">
                <form onSubmit={handleCreateDriver} className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Nome Completo *"
                    value={driverForm.name}
                    onChange={(e) => setDriverForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                  <Input
                    label="CPF (mascarado na gravação)"
                    placeholder="000.000.000-00"
                    value={driverForm.cpf}
                    onChange={(e) => setDriverForm((p) => ({ ...p, cpf: e.target.value }))}
                  />
                  <Input
                    label="Nº CNH *"
                    value={driverForm.cnhNumber}
                    onChange={(e) => setDriverForm((p) => ({ ...p, cnhNumber: e.target.value }))}
                    required
                  />
                  <Input
                    label="Categoria CNH *"
                    value={driverForm.cnhCategory}
                    onChange={(e) => setDriverForm((p) => ({ ...p, cnhCategory: e.target.value }))}
                    required
                  />
                  <Input
                    label="Validade CNH *"
                    type="date"
                    value={driverForm.cnhExpiresAt}
                    onChange={(e) =>
                      setDriverForm((p) => ({ ...p, cnhExpiresAt: e.target.value }))
                    }
                    required
                  />
                  <div className="flex items-end justify-end">
                    <Button type="submit" variant="primary" disabled={busy}>
                      Salvar Motorista
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <DataTable caption="Motoristas Autorizados da Câmara">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Motorista</TableHeaderCell>
                <TableHeaderCell>CPF (LGPD)</TableHeaderCell>
                <TableHeaderCell>CNH / Categoria</TableHeaderCell>
                <TableHeaderCell>Validade CNH</TableHeaderCell>
                <TableHeaderCell>Situação</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {drivers.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="text-xs font-bold">{d.name}</TableCell>
                  <TableCell className="font-mono text-xs">{d.cpfMasked}</TableCell>
                  <TableCell className="text-xs">
                    {d.cnhNumber} (Cat. {d.cnhCategory})
                  </TableCell>
                  <TableCell>
                    <Badge variant={d.isCnhExpired ? "red" : "green"}>
                      {formatDateBR(d.cnhExpiresAt)} {d.isCnhExpired ? "(Vencida)" : ""}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge variant={d.isActive ? "green" : "red"}>
                        {d.isActive ? "Ativo" : "Inativo"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => handleToggleDriverActive(d)}
                      >
                        {d.isActive ? "Inativar" : "Reativar"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </DataTable>
        </div>
      )}

      {/* ABA 3: ALERTAS ANTIFRAUDE */}
      {activeTab === "alertas" && (
        <div className="space-y-4">
          {alerts.map((alert) => (
            <Card key={alert.id}>
              <CardHeader className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={alert.severity === "RED" ? "red" : "orange"}>
                      {labelPtBr(alert.severity)} • {FUEL_ALERT_TYPE_LABELS[alert.alertType]}
                    </Badge>
                    <Badge variant={alert.resolved ? "green" : "slate"}>
                      {alert.resolved ? "Resolvido" : "Pendente"}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2 text-base">
                    {alert.vehicle.plate} — {alert.vehicle.brand} {alert.vehicle.model} (
                    {alert.fuelLog.requisitionNumber})
                  </CardTitle>
                </div>
                {!alert.resolved && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setResolveAlertId(alert.id);
                      setResolvedNote("");
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Resolver Alerta
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-ink">{alert.description}</p>
                <p className="text-xs text-ink-muted">
                  Gerado em {formatDateTimeBR(alert.createdAt)} • Abastecimento:{" "}
                  {alert.fuelLog.liters} L ({formatCurrencyBRL(alert.fuelLog.totalValue)})
                </p>
                {alert.resolved && (
                  <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950">
                    <strong>Providência registrada ({formatDateTimeBR(alert.resolvedAt)}):</strong>{" "}
                    {alert.resolvedNote}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
          {alerts.length === 0 && (
            <Card>
              <CardContent className="py-8 text-center text-sm text-ink-muted">
                Nenhum alerta antifraude registrado.
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* MODAL RESOLVER ALERTA */}
      {resolveAlertId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-alert-title"
        >
          <Card className="w-full max-w-lg">
            <CardHeader>
              <CardTitle id="resolve-alert-title">Resolver Alerta Antifraude</CardTitle>
              <CardDescription>
                Ao confirmar, o alerta vinculado no Painel PNTP do Controle Interno também será
                marcado como resolvido e auditado.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleResolveAlert} className="space-y-4">
                <Input
                  label="Justificativa / Providência Adotada *"
                  placeholder="Ex: Verificado boletim de tráfego rural e manutenção corretiva no veículo."
                  value={resolvedNote}
                  onChange={(e) => setResolvedNote(e.target.value)}
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setResolveAlertId(null)}>
                    Cancelar
                  </Button>
                  <Button type="submit" variant="primary" disabled={busy}>
                    Confirmar Resolução Sincronizada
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

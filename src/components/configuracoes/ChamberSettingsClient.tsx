"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { BoardRole } from "@prisma/client";
import {
  Building2,
  CheckCircle2,
  Gavel,
  KeyRound,
  LocateFixed,
  Pencil,
  Plus,
  Save,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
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
import { formatDateTimeBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { type AppUserRole, getRoleLabel } from "@/lib/rbac";

export interface SettingsChamberData {
  id: string;
  slug: string;
  customDomain: string | null;
  name: string;
  officialName: string;
  cnpj: string;
  municipality: string;
  state: string;
  address: string;
  phone: string;
  email: string;
  officeHours: string | null;
  websiteUrl: string | null;
  instagramUrl: string | null;
  officialGazetteUrl: string | null;
  esicEmail: string | null;
  ouvidoriaEmail: string | null;
  organicLawUrl: string | null;
  internalRegimentUrl: string | null;
  radarUrl: string;
  youtubeChannelUrl: string | null;
  logoUrl: string | null;
  dpoName: string;
  dpoEmail: string;
  dpoPhone: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  privacyPolicyUpdatedAt: string;
  isActive: boolean;
}

export interface SettingsRegimentData {
  councilorsCount: number;
  maxCommitteesPerCouncilor: number;
  presidentCanJoinCommittee: boolean;
  sessionDayOfWeek: number;
  sessionStartTime: string;
  sessionMaxDurationMinutes: number;
  minSessionsPerMonth: number;
  pequenoExpedienteMinutes: number;
  grandeExpedienteMinutes: number;
  ordemDoDiaMinutes: number;
  consideracoesFinaisMinutes: number;
  protocolAdvanceHours: number;
  agendaDeliveryAdvanceHours: number;
  committeeDeadlineOrdinaryDays: number;
  committeeDeadlineUrgencyDays: number;
  committeeDeadlineSpecialDays: number;
  committeeViewRequestDays: number;
  committeeAvocationHours: number;
  lomAmendmentIntersticeDays: number;
  autographDeadlineBusinessDays: number;
  sanctionVetoDeadlineBusinessDays: number;
  vetoJudgmentDeadlineDays: number;
  mayorAccountsDeadlineDays: number;
  officialGazetteDeadlineDays: number;
  duodecimoDueDay: number;
  plenaryLatitude: number;
  plenaryLongitude: number;
  plenaryRadiusMeters: number;
  plenaryWifiCidrs: string[];
  qrRotationSeconds: number;
}

export interface SettingsUserItem {
  id: string;
  chamberId: string;
  name: string;
  email: string;
  role: AppUserRole;
  cpfMasked: string | null;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  councilorProfile: {
    id: string;
    parliamentaryName: string;
    party: string;
    boardRole: BoardRole;
    isActive: boolean;
  } | null;
}

export interface SettingsCouncilorItem {
  id: string;
  chamberId: string;
  userId: string;
  parliamentaryName: string;
  party: string;
  legislature: string;
  boardRole: BoardRole;
  isPartyLeader: boolean;
  biography: string | null;
  photoUrl: string | null;
  isActive: boolean;
  mandateStart: string;
  mandateEnd: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: AppUserRole;
    isActive: boolean;
  };
}

interface ChamberSettingsClientProps {
  initialChamber: SettingsChamberData;
  initialRegiment: SettingsRegimentData;
  initialUsers: SettingsUserItem[];
  initialCouncilors: SettingsCouncilorItem[];
  currentUserId: string;
  currentUserRole: AppUserRole;
}

type SettingsTabId = "chamber" | "regiment" | "users" | "councilors";

const ALL_USER_ROLES: readonly AppUserRole[] = [
  "SUPER_ADMIN",
  "CHAMBER_ADMIN",
  "PRESIDENT",
  "BOARD_MEMBER",
  "COUNCILOR",
  "LEGISLATIVE_SECRETARY",
  "LEGAL_COUNSEL",
  "INTERNAL_CONTROL",
  "TRANSPARENCY_EDITOR",
  "ASSET_FLEET_MANAGER",
];

const BOARD_ROLES: readonly BoardRole[] = [
  "NONE",
  "PRESIDENT",
  "FIRST_VICE_PRESIDENT",
  "SECOND_VICE_PRESIDENT",
  "FIRST_SECRETARY",
  "SECOND_SECRETARY",
];

const SESSION_DAYS = [
  { value: 0, label: "Domingo" },
  { value: 1, label: "Segunda-feira" },
  { value: 2, label: "Terça-feira" },
  { value: 3, label: "Quarta-feira" },
  { value: 4, label: "Quinta-feira" },
  { value: 5, label: "Sexta-feira" },
  { value: 6, label: "Sábado" },
];

function getInitials(name: string): string {
  const cleaned = name.replace(/^Ver\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ChamberSettingsClient({
  initialChamber,
  initialRegiment,
  initialUsers,
  initialCouncilors,
  currentUserId,
  currentUserRole,
}: ChamberSettingsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTabId>("chamber");
  const [chamber, setChamber] = useState<SettingsChamberData>(initialChamber);
  const [users, setUsers] = useState<SettingsUserItem[]>(initialUsers);
  const [councilors, setCouncilors] =
    useState<SettingsCouncilorItem[]>(initialCouncilors);

  const [busy, setBusy] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "danger" | "info" | "warning";
    title: string;
    message: string;
  } | null>(null);

  // Aba 1 — Dados Institucionais & LGPD
  const [chamberForm, setChamberForm] = useState({
    name: initialChamber.name,
    officialName: initialChamber.officialName,
    cnpj: initialChamber.cnpj,
    municipality: initialChamber.municipality,
    state: initialChamber.state,
    address: initialChamber.address,
    phone: initialChamber.phone,
    email: initialChamber.email,
    officeHours: initialChamber.officeHours ?? "",
    websiteUrl: initialChamber.websiteUrl ?? "",
    instagramUrl: initialChamber.instagramUrl ?? "",
    officialGazetteUrl: initialChamber.officialGazetteUrl ?? "",
    esicEmail: initialChamber.esicEmail ?? "",
    ouvidoriaEmail: initialChamber.ouvidoriaEmail ?? "",
    organicLawUrl: initialChamber.organicLawUrl ?? (null as string | null),
    internalRegimentUrl: initialChamber.internalRegimentUrl ?? (null as string | null),
    radarUrl: initialChamber.radarUrl,
    youtubeChannelUrl: initialChamber.youtubeChannelUrl ?? "",
    logoUrl: initialChamber.logoUrl ?? (null as string | null),
    dpoName: initialChamber.dpoName,
    dpoEmail: initialChamber.dpoEmail,
    dpoPhone: initialChamber.dpoPhone ?? "",
    primaryColor: initialChamber.primaryColor,
    secondaryColor: initialChamber.secondaryColor,
    accentColor: initialChamber.accentColor,
  });

  // Aba 2 — Regimento & Plenário ao Vivo
  const [regimentForm, setRegimentForm] = useState({
    councilorsCount: String(initialRegiment.councilorsCount),
    maxCommitteesPerCouncilor: String(initialRegiment.maxCommitteesPerCouncilor),
    presidentCanJoinCommittee: initialRegiment.presidentCanJoinCommittee,
    sessionDayOfWeek: String(initialRegiment.sessionDayOfWeek),
    sessionStartTime: initialRegiment.sessionStartTime,
    sessionMaxDurationMinutes: String(initialRegiment.sessionMaxDurationMinutes),
    minSessionsPerMonth: String(initialRegiment.minSessionsPerMonth),
    pequenoExpedienteMinutes: String(initialRegiment.pequenoExpedienteMinutes),
    grandeExpedienteMinutes: String(initialRegiment.grandeExpedienteMinutes),
    ordemDoDiaMinutes: String(initialRegiment.ordemDoDiaMinutes),
    consideracoesFinaisMinutes: String(
      initialRegiment.consideracoesFinaisMinutes
    ),
    protocolAdvanceHours: String(initialRegiment.protocolAdvanceHours),
    agendaDeliveryAdvanceHours: String(
      initialRegiment.agendaDeliveryAdvanceHours
    ),
    committeeDeadlineOrdinaryDays: String(
      initialRegiment.committeeDeadlineOrdinaryDays
    ),
    committeeDeadlineUrgencyDays: String(
      initialRegiment.committeeDeadlineUrgencyDays
    ),
    committeeDeadlineSpecialDays: String(
      initialRegiment.committeeDeadlineSpecialDays
    ),
    committeeViewRequestDays: String(initialRegiment.committeeViewRequestDays),
    committeeAvocationHours: String(initialRegiment.committeeAvocationHours),
    lomAmendmentIntersticeDays: String(
      initialRegiment.lomAmendmentIntersticeDays
    ),
    autographDeadlineBusinessDays: String(
      initialRegiment.autographDeadlineBusinessDays
    ),
    sanctionVetoDeadlineBusinessDays: String(
      initialRegiment.sanctionVetoDeadlineBusinessDays
    ),
    vetoJudgmentDeadlineDays: String(initialRegiment.vetoJudgmentDeadlineDays),
    mayorAccountsDeadlineDays: String(
      initialRegiment.mayorAccountsDeadlineDays
    ),
    officialGazetteDeadlineDays: String(
      initialRegiment.officialGazetteDeadlineDays
    ),
    duodecimoDueDay: String(initialRegiment.duodecimoDueDay),
    plenaryLatitude: String(initialRegiment.plenaryLatitude),
    plenaryLongitude: String(initialRegiment.plenaryLongitude),
    plenaryRadiusMeters: String(initialRegiment.plenaryRadiusMeters),
    plenaryWifiCidrs: initialRegiment.plenaryWifiCidrs.join(", "),
    qrRotationSeconds: String(initialRegiment.qrRotationSeconds),
  });

  // Aba 3 — Usuários & Acessos
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState<{
    name: string;
    email: string;
    password: string;
    role: AppUserRole;
    cpfMasked: string;
    phone: string;
  }>({
    name: "",
    email: "",
    password: "",
    role: "LEGISLATIVE_SECRETARY",
    cpfMasked: "",
    phone: "",
  });
  const [editingUser, setEditingUser] = useState<SettingsUserItem | null>(null);
  const [editUserForm, setEditUserForm] = useState<{
    name: string;
    role: AppUserRole;
    isActive: boolean;
    newPassword: string;
  }>({
    name: "",
    role: "COUNCILOR",
    isActive: true,
    newPassword: "",
  });
  const [editUserError, setEditUserError] = useState<string | null>(null);

  // Aba 4 — Vereadores & Mesa Diretora
  const [showCreateCouncilor, setShowCreateCouncilor] = useState(false);
  const [newCouncilorForm, setNewCouncilorForm] = useState<{
    userId: string;
    parliamentaryName: string;
    party: string;
    boardRole: BoardRole;
    isPartyLeader: boolean;
    legislature: string;
    biography: string;
    photoUrl: string | null;
    votingPin: string;
  }>({
    userId: "",
    parliamentaryName: "",
    party: "",
    boardRole: "NONE",
    isPartyLeader: false,
    legislature: "2025-2028",
    biography: "",
    photoUrl: null,
    votingPin: "",
  });
  const [editingCouncilor, setEditingCouncilor] =
    useState<SettingsCouncilorItem | null>(null);
  const [editCouncilorForm, setEditCouncilorForm] = useState<{
    parliamentaryName: string;
    party: string;
    boardRole: BoardRole;
    isPartyLeader: boolean;
    legislature: string;
    biography: string;
    photoUrl: string | null;
    isActive: boolean;
    votingPin: string;
  }>({
    parliamentaryName: "",
    party: "",
    boardRole: "NONE",
    isPartyLeader: false,
    legislature: "2025-2028",
    biography: "",
    photoUrl: null,
    isActive: true,
    votingPin: "",
  });
  const [editCouncilorError, setEditCouncilorError] = useState<string | null>(
    null
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditingUser(null);
        setEditingCouncilor(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const assignableRoles = useMemo(() => {
    if (currentUserRole === "SUPER_ADMIN") {
      return ALL_USER_ROLES;
    }
    return ALL_USER_ROLES.filter((role) => role !== "SUPER_ADMIN");
  }, [currentUserRole]);

  const unlinkedUsers = useMemo(() => {
    const linkedIds = new Set(councilors.map((c) => c.userId));
    return users.filter((u) => {
      if (linkedIds.has(u.id)) return false;
      if (currentUserRole !== "SUPER_ADMIN" && u.role === "SUPER_ADMIN") {
        return false;
      }
      return true;
    });
  }, [users, councilors, currentUserRole]);

  async function refreshConfigSnapshot() {
    const response = await fetch("/api/configuracoes", { cache: "no-store" });
    if (!response.ok) return;
    const data = (await response.json()) as {
      chamber?: SettingsChamberData;
      users?: SettingsUserItem[];
      councilors?: SettingsCouncilorItem[];
    };
    if (data.chamber) {
      setChamber(data.chamber);
      setChamberForm((prev) => ({
        ...prev,
        logoUrl: data.chamber?.logoUrl ?? null,
        organicLawUrl: data.chamber?.organicLawUrl ?? null,
        internalRegimentUrl: data.chamber?.internalRegimentUrl ?? null,
      }));
    }
    if (Array.isArray(data.users)) setUsers(data.users);
    if (Array.isArray(data.councilors)) setCouncilors(data.councilors);
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) {
    const tabs: SettingsTabId[] = [
      "chamber",
      "regiment",
      "users",
      "councilors",
    ];
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = tabs[nextIndex];
      setActiveTab(targetTab);
      const el = document.getElementById(`tab-${targetTab}`);
      el?.focus();
    }
  }

  // Submissão Aba 1
  async function handleSaveChamber(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/configuracoes/chamber", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...chamberForm,
          officeHours: chamberForm.officeHours.trim() || null,
          websiteUrl: chamberForm.websiteUrl.trim() || null,
          instagramUrl: chamberForm.instagramUrl.trim() || null,
          officialGazetteUrl: chamberForm.officialGazetteUrl.trim() || null,
          esicEmail: chamberForm.esicEmail.trim() || null,
          ouvidoriaEmail: chamberForm.ouvidoriaEmail.trim() || null,
          organicLawUrl: chamberForm.organicLawUrl?.trim() || null,
          internalRegimentUrl: chamberForm.internalRegimentUrl?.trim() || null,
          youtubeChannelUrl: chamberForm.youtubeChannelUrl.trim() || null,
          logoUrl: chamberForm.logoUrl?.trim() || null,
          dpoPhone: chamberForm.dpoPhone.trim() || null,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        chamber?: SettingsChamberData;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao salvar dados institucionais",
          message:
            payload.error ||
            "Não foi possível atualizar os dados da Câmara. Revise os campos.",
        });
        return;
      }

      if (payload.chamber) {
        setChamber(payload.chamber);
        setChamberForm((prev) => ({
          ...prev,
          logoUrl: payload.chamber?.logoUrl ?? null,
        }));
      }
      router.refresh();

      setFeedback({
        variant: "success",
        title: "Dados institucionais e LGPD salvos",
        message:
          "As informações da Câmara, contatos, DPO e identidade visual foram atualizadas.",
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao salvar os dados institucionais.",
      });
    } finally {
      setBusy(false);
    }
  }

  // Geolocalização na Aba 2
  function handleUseCurrentLocation() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setFeedback({
        variant: "warning",
        title: "Geolocalização indisponível",
        message:
          "Este navegador não suporta captura automática de coordenadas GPS.",
      });
      return;
    }

    setLocatingGps(true);
    setFeedback(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocatingGps(false);
        setRegimentForm((prev) => ({
          ...prev,
          plenaryLatitude: position.coords.latitude.toFixed(6),
          plenaryLongitude: position.coords.longitude.toFixed(6),
        }));
        setFeedback({
          variant: "info",
          title: "Localização capturada",
          message:
            "As coordenadas atuais do dispositivo foram preenchidas. Clique em 'Salvar Regimento e Plenário' para gravar.",
        });
      },
      (error) => {
        setLocatingGps(false);
        let msg = "Não foi possível obter sua localização atual.";
        if (error.code === error.PERMISSION_DENIED) {
          msg =
            "Permissão de localização negada no navegador. Autorize o acesso ou informe latitude e longitude manualmente.";
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg =
            "Sinal de localização indisponível no momento. Tente novamente ou preencha manualmente.";
        } else if (error.code === error.TIMEOUT) {
          msg = "Tempo limite excedido ao tentar obter coordenadas GPS.";
        }
        setFeedback({
          variant: "warning",
          title: "Não foi possível capturar o GPS",
          message: msg,
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  // Submissão Aba 2
  async function handleSaveRegiment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    const wifiCidrs = regimentForm.plenaryWifiCidrs
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      const response = await fetch("/api/configuracoes/regiment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          councilorsCount: Number(regimentForm.councilorsCount),
          maxCommitteesPerCouncilor: Number(
            regimentForm.maxCommitteesPerCouncilor
          ),
          presidentCanJoinCommittee: regimentForm.presidentCanJoinCommittee,
          sessionDayOfWeek: Number(regimentForm.sessionDayOfWeek),
          sessionStartTime: regimentForm.sessionStartTime,
          sessionMaxDurationMinutes: Number(
            regimentForm.sessionMaxDurationMinutes
          ),
          minSessionsPerMonth: Number(regimentForm.minSessionsPerMonth),
          pequenoExpedienteMinutes: Number(
            regimentForm.pequenoExpedienteMinutes
          ),
          grandeExpedienteMinutes: Number(regimentForm.grandeExpedienteMinutes),
          ordemDoDiaMinutes: Number(regimentForm.ordemDoDiaMinutes),
          consideracoesFinaisMinutes: Number(
            regimentForm.consideracoesFinaisMinutes
          ),
          protocolAdvanceHours: Number(regimentForm.protocolAdvanceHours),
          agendaDeliveryAdvanceHours: Number(
            regimentForm.agendaDeliveryAdvanceHours
          ),
          committeeDeadlineOrdinaryDays: Number(
            regimentForm.committeeDeadlineOrdinaryDays
          ),
          committeeDeadlineUrgencyDays: Number(
            regimentForm.committeeDeadlineUrgencyDays
          ),
          committeeDeadlineSpecialDays: Number(
            regimentForm.committeeDeadlineSpecialDays
          ),
          committeeViewRequestDays: Number(
            regimentForm.committeeViewRequestDays
          ),
          committeeAvocationHours: Number(regimentForm.committeeAvocationHours),
          lomAmendmentIntersticeDays: Number(
            regimentForm.lomAmendmentIntersticeDays
          ),
          autographDeadlineBusinessDays: Number(
            regimentForm.autographDeadlineBusinessDays
          ),
          sanctionVetoDeadlineBusinessDays: Number(
            regimentForm.sanctionVetoDeadlineBusinessDays
          ),
          vetoJudgmentDeadlineDays: Number(
            regimentForm.vetoJudgmentDeadlineDays
          ),
          mayorAccountsDeadlineDays: Number(
            regimentForm.mayorAccountsDeadlineDays
          ),
          officialGazetteDeadlineDays: Number(
            regimentForm.officialGazetteDeadlineDays
          ),
          duodecimoDueDay: Number(regimentForm.duodecimoDueDay),
          plenaryLatitude: Number(regimentForm.plenaryLatitude),
          plenaryLongitude: Number(regimentForm.plenaryLongitude),
          plenaryRadiusMeters: Number(regimentForm.plenaryRadiusMeters),
          plenaryWifiCidrs: wifiCidrs,
          qrRotationSeconds: Number(regimentForm.qrRotationSeconds),
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        regimentConfig?: SettingsRegimentData;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao salvar Regimento e Plenário",
          message:
            payload.error ||
            "Não foi possível salvar os parâmetros regimentais. Verifique os valores.",
        });
        return;
      }

      setFeedback({
        variant: "success",
        title: "Regimento e Plenário ao Vivo atualizados",
        message:
          "Os prazos regimentais, horários de sessão e cercas antifraude (GPS/Wi-Fi/QR) foram salvos.",
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao salvar as regras regimentais.",
      });
    } finally {
      setBusy(false);
    }
  }

  // Criar Usuário (Aba 3)
  async function handleCreateUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/configuracoes/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserForm.name,
          email: newUserForm.email,
          password: newUserForm.password,
          role: newUserForm.role,
          cpfMasked: newUserForm.cpfMasked.trim() || undefined,
          phone: newUserForm.phone.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        user?: SettingsUserItem;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao cadastrar usuário",
          message:
            payload.error || "Não foi possível criar o usuário na equipe.",
        });
        return;
      }

      await refreshConfigSnapshot();
      setNewUserForm({
        name: "",
        email: "",
        password: "",
        role: "LEGISLATIVE_SECRETARY",
        cpfMasked: "",
        phone: "",
      });
      setShowCreateUser(false);
      setFeedback({
        variant: "success",
        title: "Usuário cadastrado",
        message: `Conta criada para ${payload.user?.email ?? "o servidor"} com perfil ${getRoleLabel(payload.user?.role ?? newUserForm.role)}.`,
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao cadastrar usuário.",
      });
    } finally {
      setBusy(false);
    }
  }

  function openEditUserModal(user: SettingsUserItem) {
    setEditingUser(user);
    setEditUserError(null);
    setEditUserForm({
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      newPassword: "",
    });
  }

  async function handleEditUserSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingUser) return;

    setBusy(true);
    setEditUserError(null);
    setFeedback(null);

    const isSelf = editingUser.id === currentUserId;
    const bodyPayload: Record<string, unknown> = {
      name: editUserForm.name,
    };

    if (!isSelf) {
      bodyPayload.role = editUserForm.role;
      bodyPayload.isActive = editUserForm.isActive;
    }

    if (editUserForm.newPassword.length > 0) {
      bodyPayload.newPassword = editUserForm.newPassword;
    }

    try {
      const response = await fetch(
        `/api/configuracoes/users/${editingUser.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        }
      );

      const payload = (await response.json()) as {
        error?: string;
        user?: SettingsUserItem;
        revokedSessionsCount?: number;
      };

      if (!response.ok) {
        setEditUserError(
          payload.error || "Não foi possível atualizar os dados do usuário."
        );
        return;
      }

      await refreshConfigSnapshot();
      setEditingUser(null);
      const revoked = payload.revokedSessionsCount ?? 0;
      setFeedback({
        variant: "success",
        title: "Usuário atualizado",
        message:
          revoked > 0
            ? `Dados salvos e ${revoked} sessão(ões) ativa(s) revogada(s) imediatamente.`
            : "Perfil e dados do usuário atualizados com sucesso.",
      });
    } catch {
      setEditUserError("Erro de rede ao tentar atualizar o usuário.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleUserActive(user: SettingsUserItem) {
    if (user.id === currentUserId) return;
    setBusy(true);
    setFeedback(null);

    try {
      const response = await fetch(`/api/configuracoes/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !user.isActive }),
      });

      const payload = (await response.json()) as {
        error?: string;
        revokedSessionsCount?: number;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title: "Erro ao alterar status do usuário",
          message:
            payload.error || "Não foi possível alterar o status da conta.",
        });
        return;
      }

      await refreshConfigSnapshot();
      setFeedback({
        variant: user.isActive ? "warning" : "success",
        title: user.isActive ? "Usuário desativado" : "Usuário reativado",
        message: user.isActive
          ? `${user.name} foi desativado. ${payload.revokedSessionsCount ?? 0} sessão(ões) revogada(s).`
          : `${user.name} voltou a ter acesso ao sistema.`,
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao alterar status do usuário.",
      });
    } finally {
      setBusy(false);
    }
  }

  // Criar Vereador (Aba 4)
  async function handleCreateCouncilor(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/configuracoes/councilors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: newCouncilorForm.userId,
          parliamentaryName: newCouncilorForm.parliamentaryName,
          party: newCouncilorForm.party,
          boardRole: newCouncilorForm.boardRole,
          isPartyLeader: newCouncilorForm.isPartyLeader,
          legislature: newCouncilorForm.legislature,
          biography: newCouncilorForm.biography.trim() || undefined,
          photoUrl: newCouncilorForm.photoUrl?.trim() || null,
          votingPin: newCouncilorForm.votingPin.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        councilor?: SettingsCouncilorItem;
      };

      if (!response.ok) {
        setFeedback({
          variant: "danger",
          title:
            response.status === 409
              ? "Conflito na Mesa Diretora / Cadastro"
              : "Erro ao vincular Vereador",
          message:
            payload.error || "Não foi possível cadastrar o perfil parlamentar.",
        });
        return;
      }

      await refreshConfigSnapshot();
      router.refresh();
      setNewCouncilorForm({
        userId: "",
        parliamentaryName: "",
        party: "",
        boardRole: "NONE",
        isPartyLeader: false,
        legislature: "2025-2028",
        biography: "",
        photoUrl: null,
        votingPin: "",
      });
      setShowCreateCouncilor(false);
      setFeedback({
        variant: "success",
        title: "Vereador vinculado com sucesso",
        message: `${payload.councilor?.parliamentaryName ?? "Parlamentar"} cadastrado na legislatura ${payload.councilor?.legislature ?? "atual"}.`,
      });
    } catch {
      setFeedback({
        variant: "danger",
        title: "Falha de comunicação",
        message: "Erro de rede ao cadastrar perfil parlamentar.",
      });
    } finally {
      setBusy(false);
    }
  }

  function openEditCouncilorModal(councilor: SettingsCouncilorItem) {
    setEditingCouncilor(councilor);
    setEditCouncilorError(null);
    setEditCouncilorForm({
      parliamentaryName: councilor.parliamentaryName,
      party: councilor.party,
      boardRole: councilor.boardRole,
      isPartyLeader: councilor.isPartyLeader,
      legislature: councilor.legislature,
      biography: councilor.biography ?? "",
      photoUrl: councilor.photoUrl ?? null,
      isActive: councilor.isActive,
      votingPin: "",
    });
  }

  async function handleEditCouncilorSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    if (!editingCouncilor) return;

    setBusy(true);
    setEditCouncilorError(null);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/configuracoes/councilors/${editingCouncilor.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            parliamentaryName: editCouncilorForm.parliamentaryName,
            party: editCouncilorForm.party,
            boardRole: editCouncilorForm.boardRole,
            isPartyLeader: editCouncilorForm.isPartyLeader,
            legislature: editCouncilorForm.legislature,
            biography: editCouncilorForm.biography.trim() || null,
            photoUrl: editCouncilorForm.photoUrl?.trim() || null,
            isActive: editCouncilorForm.isActive,
            votingPin: editCouncilorForm.votingPin.trim() || undefined,
          }),
        }
      );

      const payload = (await response.json()) as {
        error?: string;
        councilor?: SettingsCouncilorItem;
      };

      if (!response.ok) {
        const message =
          payload.error || "Não foi possível atualizar os dados do vereador.";
        setEditCouncilorError(message);
        setFeedback({
          variant: "danger",
          title:
            response.status === 409
              ? "Conflito na Mesa Diretora"
              : "Erro ao atualizar vereador",
          message,
        });
        return;
      }

      await refreshConfigSnapshot();
      router.refresh();
      setEditingCouncilor(null);
      setFeedback({
        variant: "success",
        title: "Perfil parlamentar atualizado",
        message: `As informações de ${editCouncilorForm.parliamentaryName} foram salvas.`,
      });
    } catch {
      setEditCouncilorError("Erro de rede ao atualizar o vereador.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{
    id: SettingsTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "chamber", label: "Dados Institucionais & LGPD", icon: Building2 },
    { id: "regiment", label: "Regimento & Plenário ao Vivo", icon: Gavel },
    { id: "users", label: "Usuários & Acessos", icon: Users },
    { id: "councilors", label: "Vereadores & Mesa Diretora", icon: UserCheck },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy" dot>
              {getRoleLabel(currentUserRole)}
            </Badge>
            <Badge variant="green" dot>
              {chamber.municipality}-{chamber.state} • {chamber.slug}
            </Badge>
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-civic-950 sm:text-3xl">
            Configurações, Equipe e Vereadores
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {chamber.name} • Parâmetros regimentais, LGPD, gestão de usuários e
            composição da Mesa Diretora isolados para esta Câmara.
          </p>
        </div>
      </div>

      {/* Feedback global */}
      {feedback && (
        <AlertBanner variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* Barra de 4 Abas Acessíveis */}
      <div
        role="tablist"
        aria-label="Seções de configurações da Câmara"
        className="grid grid-cols-1 gap-2 rounded-2xl border border-line bg-surface-elevated p-2 shadow-card sm:grid-cols-2 lg:flex lg:flex-wrap"
      >
        {tabs.map((tab, index) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                isSelected
                  ? "bg-civic-900 text-white shadow-sm"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ABA 1: Dados Institucionais & LGPD */}
      {activeTab === "chamber" && (
        <section
          id="panel-chamber"
          role="tabpanel"
          aria-labelledby="tab-chamber"
        >
          <Card>
            <CardHeader>
              <CardTitle>Dados Institucionais, Contatos, LGPD &amp; Cores</CardTitle>
              <CardDescription>
                Informações exibidas no Portal da Transparência, cabeçalhos de
                documentos oficiais, Política de Privacidade e Radar da Atricon.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveChamber} className="space-y-6">
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3 text-xs text-ink-muted">
                  <span>
                    <strong className="text-ink">Identificador (slug):</strong>{" "}
                    <code>{chamber.slug}</code>
                  </span>
                  <span>•</span>
                  <span className="break-all">
                    <strong className="text-ink">Domínio personalizado:</strong>{" "}
                    {chamber.customDomain ?? "Não configurado (gerido pelo Super Admin)"}
                  </span>
                  <span>•</span>
                  <span>
                    <strong className="text-ink">Política LGPD atualizada:</strong>{" "}
                    {formatDateTimeBR(chamber.privacyPolicyUpdatedAt)}
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Input
                    label="Nome Usual da Câmara"
                    required
                    value={chamberForm.name}
                    onChange={(e) =>
                      setChamberForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Nome Oficial Completo"
                      required
                      value={chamberForm.officialName}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          officialName: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <Input
                    label="CNPJ"
                    required
                    value={chamberForm.cnpj}
                    onChange={(e) =>
                      setChamberForm((prev) => ({ ...prev, cnpj: e.target.value }))
                    }
                  />
                  <Input
                    label="Município"
                    required
                    value={chamberForm.municipality}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        municipality: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="UF"
                    required
                    maxLength={2}
                    value={chamberForm.state}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        state: e.target.value.toUpperCase(),
                      }))
                    }
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Endereço Completo"
                      required
                      value={chamberForm.address}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          address: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <Input
                    label="Telefone Institucional"
                    required
                    value={chamberForm.phone}
                    onChange={(e) =>
                      setChamberForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                  />
                  <Input
                    label="E-mail Institucional"
                    type="email"
                    required
                    value={chamberForm.email}
                    onChange={(e) =>
                      setChamberForm((prev) => ({ ...prev, email: e.target.value }))
                    }
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Horário de Funcionamento (Atendimento Presencial)"
                      placeholder="Ex.: Segunda a sexta-feira, das 08h às 13h30"
                      value={chamberForm.officeHours}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          officeHours: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <Input
                    label="E-mail do e-SIC (opcional)"
                    type="email"
                    placeholder="esic@camara..."
                    value={chamberForm.esicEmail}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        esicEmail: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="E-mail da Ouvidoria (opcional)"
                    type="email"
                    placeholder="ouvidoria@camara..."
                    value={chamberForm.ouvidoriaEmail}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        ouvidoriaEmail: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Site Oficial (URL opcional)"
                    type="url"
                    placeholder="https://..."
                    value={chamberForm.websiteUrl}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        websiteUrl: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Instagram Oficial (URL opcional)"
                    type="url"
                    placeholder="https://instagram.com/..."
                    value={chamberForm.instagramUrl}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        instagramUrl: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Canal YouTube / TV Câmara (URL opcional)"
                    type="url"
                    placeholder="https://youtube.com/..."
                    value={chamberForm.youtubeChannelUrl}
                    onChange={(e) =>
                      setChamberForm((prev) => ({
                        ...prev,
                        youtubeChannelUrl: e.target.value,
                      }))
                    }
                  />
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Input
                      label="Link do Diário Oficial dos Municípios (URL opcional)"
                      type="url"
                      placeholder="https://www.diarioficialdosmunicipios.org/..."
                      value={chamberForm.officialGazetteUrl}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          officialGazetteUrl: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Input
                      label="Link do Radar da Transparência Pública (PNTP 2.9)"
                      type="url"
                      required
                      value={chamberForm.radarUrl}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          radarUrl: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Brasão Oficial + Documentos Estruturantes (Lei Orgânica e Regimento Interno) */}
                <div className="rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <FileUploadField
                    category="chamber-logo"
                    entityId={chamber.id}
                    label="Brasão Oficial da Câmara"
                    hint="Exibido no cabeçalho e rodapé do Portal, Painel TV do Plenário e documentos oficiais."
                    previewVariant="logo"
                    value={chamberForm.logoUrl}
                    onChange={(url) => {
                      setChamberForm((prev) => ({ ...prev, logoUrl: url }));
                      setChamber((prev) => ({ ...prev, logoUrl: url }));
                      router.refresh();
                    }}
                  />
                </div>

                <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <legend className="px-2 text-sm font-bold text-civic-950">
                    Documentos Estruturantes (/institucional — Lei Orgânica e Regimento Interno)
                  </legend>
                  <div className="grid gap-5 lg:grid-cols-2">
                    <div className="space-y-3">
                      <FileUploadField
                        category="organic-law-pdf"
                        entityId={chamber.id}
                        label="PDF da Lei Orgânica Municipal"
                        hint="Envie o PDF consolidado (até 10 MB) ou informe uma URL externa abaixo."
                        value={chamberForm.organicLawUrl}
                        onChange={(url) => {
                          setChamberForm((prev) => ({ ...prev, organicLawUrl: url }));
                          setChamber((prev) => ({ ...prev, organicLawUrl: url }));
                          router.refresh();
                        }}
                      />
                      <Input
                        label="Ou URL direta da Lei Orgânica (http://, https:// ou /api/uploads/...)"
                        placeholder="https://... ou /api/uploads/..."
                        value={chamberForm.organicLawUrl ?? ""}
                        onChange={(e) =>
                          setChamberForm((prev) => ({
                            ...prev,
                            organicLawUrl: e.target.value || null,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-3">
                      <FileUploadField
                        category="internal-regiment-pdf"
                        entityId={chamber.id}
                        label="PDF do Regimento Interno"
                        hint="Envie o PDF oficial do Regimento (até 10 MB) ou informe uma URL externa abaixo."
                        value={chamberForm.internalRegimentUrl}
                        onChange={(url) => {
                          setChamberForm((prev) => ({
                            ...prev,
                            internalRegimentUrl: url,
                          }));
                          setChamber((prev) => ({
                            ...prev,
                            internalRegimentUrl: url,
                          }));
                          router.refresh();
                        }}
                      />
                      <Input
                        label="Ou URL direta do Regimento Interno (http://, https:// ou /api/uploads/...)"
                        placeholder="https://... ou /api/uploads/..."
                        value={chamberForm.internalRegimentUrl ?? ""}
                        onChange={(e) =>
                          setChamberForm((prev) => ({
                            ...prev,
                            internalRegimentUrl: e.target.value || null,
                          }))
                        }
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Bloco LGPD */}
                <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <legend className="px-2 text-sm font-bold text-civic-950">
                    Encarregado pelo Tratamento de Dados (DPO — LGPD Dim. 15)
                  </legend>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Input
                      label="Nome do Encarregado (DPO)"
                      required
                      value={chamberForm.dpoName}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          dpoName: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="E-mail do DPO"
                      type="email"
                      required
                      value={chamberForm.dpoEmail}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          dpoEmail: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Telefone do DPO (opcional)"
                      value={chamberForm.dpoPhone}
                      onChange={(e) =>
                        setChamberForm((prev) => ({
                          ...prev,
                          dpoPhone: e.target.value,
                        }))
                      }
                    />
                  </div>
                </fieldset>

                {/* Cores Institucionais */}
                <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <legend className="px-2 text-sm font-bold text-civic-950">
                    Paleta Institucional da Câmara
                  </legend>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="chamber-primary-color"
                        className="block text-sm font-semibold text-ink"
                      >
                        Cor Primária
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="chamber-primary-color"
                          type="color"
                          value={chamberForm.primaryColor}
                          onChange={(e) =>
                            setChamberForm((prev) => ({
                              ...prev,
                              primaryColor: e.target.value,
                            }))
                          }
                          className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface-elevated p-1"
                        />
                        <input
                          type="text"
                          aria-label="Hexadecimal da cor primária"
                          value={chamberForm.primaryColor}
                          onChange={(e) =>
                            setChamberForm((prev) => ({
                              ...prev,
                              primaryColor: e.target.value,
                            }))
                          }
                          className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3 font-mono text-xs text-ink"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="chamber-secondary-color"
                        className="block text-sm font-semibold text-ink"
                      >
                        Cor Secundária
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="chamber-secondary-color"
                          type="color"
                          value={chamberForm.secondaryColor}
                          onChange={(e) =>
                            setChamberForm((prev) => ({
                              ...prev,
                              secondaryColor: e.target.value,
                            }))
                          }
                          className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface-elevated p-1"
                        />
                        <input
                          type="text"
                          aria-label="Hexadecimal da cor secundária"
                          value={chamberForm.secondaryColor}
                          onChange={(e) =>
                            setChamberForm((prev) => ({
                              ...prev,
                              secondaryColor: e.target.value,
                            }))
                          }
                          className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3 font-mono text-xs text-ink"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="chamber-accent-color"
                        className="block text-sm font-semibold text-ink"
                      >
                        Cor de Destaque
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="chamber-accent-color"
                          type="color"
                          value={chamberForm.accentColor}
                          onChange={(e) =>
                            setChamberForm((prev) => ({
                              ...prev,
                              accentColor: e.target.value,
                            }))
                          }
                          className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-surface-elevated p-1"
                        />
                        <input
                          type="text"
                          aria-label="Hexadecimal da cor de destaque"
                          value={chamberForm.accentColor}
                          onChange={(e) =>
                            setChamberForm((prev) => ({
                              ...prev,
                              accentColor: e.target.value,
                            }))
                          }
                          className="min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3 font-mono text-xs text-ink"
                        />
                      </div>
                    </div>
                  </div>
                </fieldset>

                <div className="flex justify-end">
                  <Button type="submit" disabled={busy}>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Salvando..." : "Salvar Dados Institucionais"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </section>
      )}

      {/* ABA 2: Regimento & Plenário ao Vivo */}
      {activeTab === "regiment" && (
        <section
          id="panel-regiment"
          role="tabpanel"
          aria-labelledby="tab-regiment"
        >
          <Card>
            <CardHeader>
              <CardTitle>Parâmetros Regimentais &amp; Plenário ao Vivo</CardTitle>
              <CardDescription>
                Configure composição legislativa, prazos das comissões, tempos de
                sessão e validação antifraude (GPS + Wi-Fi + QR Rotativo).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveRegiment} className="space-y-6">
                {/* Composição & Sessão */}
                <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <legend className="px-2 text-sm font-bold text-civic-950">
                    1. Estrutura e Sessões Ordinárias
                  </legend>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      label="Nº de Vereadores"
                      type="number"
                      min={5}
                      max={55}
                      required
                      value={regimentForm.councilorsCount}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          councilorsCount: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Máx. Comissões / Vereador"
                      type="number"
                      min={1}
                      max={10}
                      required
                      value={regimentForm.maxCommitteesPerCouncilor}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          maxCommitteesPerCouncilor: e.target.value,
                        }))
                      }
                    />
                    <div className="space-y-1.5">
                      <label
                        htmlFor="session-day-of-week"
                        className="block text-sm font-semibold text-ink"
                      >
                        Dia da Sessão Ordinária
                      </label>
                      <select
                        id="session-day-of-week"
                        value={regimentForm.sessionDayOfWeek}
                        onChange={(e) =>
                          setRegimentForm((prev) => ({
                            ...prev,
                            sessionDayOfWeek: e.target.value,
                          }))
                        }
                        className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink shadow-sm"
                      >
                        {SESSION_DAYS.map((day) => (
                          <option key={day.value} value={day.value}>
                            {day.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Input
                      label="Horário da Sessão (HH:MM)"
                      required
                      placeholder="19:00"
                      value={regimentForm.sessionStartTime}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          sessionStartTime: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Duração Máxima (min)"
                      type="number"
                      min={30}
                      max={600}
                      required
                      value={regimentForm.sessionMaxDurationMinutes}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          sessionMaxDurationMinutes: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Mín. Sessões / Mês"
                      type="number"
                      min={1}
                      max={30}
                      required
                      value={regimentForm.minSessionsPerMonth}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          minSessionsPerMonth: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Pequeno Expediente (min)"
                      type="number"
                      min={5}
                      max={180}
                      required
                      value={regimentForm.pequenoExpedienteMinutes}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          pequenoExpedienteMinutes: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Grande Expediente (min)"
                      type="number"
                      min={5}
                      max={180}
                      required
                      value={regimentForm.grandeExpedienteMinutes}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          grandeExpedienteMinutes: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Ordem do Dia (min)"
                      type="number"
                      min={10}
                      max={240}
                      required
                      value={regimentForm.ordemDoDiaMinutes}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          ordemDoDiaMinutes: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Considerações Finais (min)"
                      type="number"
                      min={5}
                      max={180}
                      required
                      value={regimentForm.consideracoesFinaisMinutes}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          consideracoesFinaisMinutes: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-elevated px-4 py-2.5 text-sm font-medium text-ink">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-line text-civic-900"
                      checked={regimentForm.presidentCanJoinCommittee}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          presidentCanJoinCommittee: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      Permitir que o Presidente da Câmara integre Comissões
                      Permanentes (padrão regimental: desmarcado)
                    </span>
                  </label>
                </fieldset>

                {/* Prazos Legais */}
                <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <legend className="px-2 text-sm font-bold text-civic-950">
                    2. Prazos Regimentais e da Lei Orgânica
                  </legend>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      label="Antecedência Protocolo (h)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.protocolAdvanceHours}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          protocolAdvanceHours: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Entrega de Pauta (h)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.agendaDeliveryAdvanceHours}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          agendaDeliveryAdvanceHours: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Comissão Ordinário (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.committeeDeadlineOrdinaryDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          committeeDeadlineOrdinaryDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Comissão Urgência (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.committeeDeadlineUrgencyDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          committeeDeadlineUrgencyDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Comissão Orçamento/Contas (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.committeeDeadlineSpecialDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          committeeDeadlineSpecialDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Pedido de Vista (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.committeeViewRequestDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          committeeViewRequestDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Avocação do Relator (h)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.committeeAvocationHours}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          committeeAvocationHours: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Interstício Emenda LOM (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.lomAmendmentIntersticeDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          lomAmendmentIntersticeDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Envio Autógrafo (dias úteis)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.autographDeadlineBusinessDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          autographDeadlineBusinessDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Sanção / Veto (dias úteis)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.sanctionVetoDeadlineBusinessDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          sanctionVetoDeadlineBusinessDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Julgamento de Veto (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.vetoJudgmentDeadlineDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          vetoJudgmentDeadlineDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Contas do Prefeito (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.mayorAccountsDeadlineDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          mayorAccountsDeadlineDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Diário Oficial (dias)"
                      type="number"
                      min={1}
                      required
                      value={regimentForm.officialGazetteDeadlineDays}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          officialGazetteDeadlineDays: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Dia Limite Duodécimo"
                      type="number"
                      min={1}
                      max={28}
                      required
                      value={regimentForm.duodecimoDueDay}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          duodecimoDueDay: e.target.value,
                        }))
                      }
                    />
                  </div>
                </fieldset>

                {/* Plenário ao Vivo */}
                <fieldset className="space-y-4 rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5">
                  <legend className="px-2 text-sm font-bold text-civic-950">
                    3. Presença Antifraude do Plenário ao Vivo (GPS + Wi-Fi + QR)
                  </legend>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-elevated p-3.5">
                    <p className="text-xs leading-relaxed text-ink-muted">
                      Defina o ponto central do Plenário para validação de check-in
                      presencial no App PWA do Vereador.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={locatingGps}
                      onClick={handleUseCurrentLocation}
                    >
                      <LocateFixed className="h-4 w-4" aria-hidden="true" />
                      {locatingGps
                        ? "Obtendo coordenadas..."
                        : "Usar minha localização atual"}
                    </Button>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      label="Latitude do Plenário"
                      type="number"
                      step="any"
                      required
                      value={regimentForm.plenaryLatitude}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          plenaryLatitude: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Longitude do Plenário"
                      type="number"
                      step="any"
                      required
                      value={regimentForm.plenaryLongitude}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          plenaryLongitude: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Raio Permitido (metros)"
                      type="number"
                      min={10}
                      max={5000}
                      required
                      value={regimentForm.plenaryRadiusMeters}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          plenaryRadiusMeters: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Rotação do QR Code (segundos)"
                      type="number"
                      min={15}
                      max={300}
                      required
                      value={regimentForm.qrRotationSeconds}
                      onChange={(e) =>
                        setRegimentForm((prev) => ({
                          ...prev,
                          qrRotationSeconds: e.target.value,
                        }))
                      }
                    />
                    <div className="sm:col-span-2 lg:col-span-4">
                      <Input
                        label="Faixas de IP / Wi-Fi do Plenário (CIDRs)"
                        hint="Separe múltiplos CIDRs por vírgula (ex.: 192.168.10.0/24, 127.0.0.1/32)."
                        required
                        value={regimentForm.plenaryWifiCidrs}
                        onChange={(e) =>
                          setRegimentForm((prev) => ({
                            ...prev,
                            plenaryWifiCidrs: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>
                </fieldset>

                <div className="flex justify-end">
                  <Button type="submit" disabled={busy}>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Salvando..." : "Salvar Regimento e Plenário"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </section>
      )}

      {/* ABA 3: Usuários & Acessos */}
      {activeTab === "users" && (
        <section
          id="panel-users"
          role="tabpanel"
          aria-labelledby="tab-users"
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-civic-950">
                Equipe &amp; Controle de Acessos ({users.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Gerencie contas internas da Câmara, perfis RBAC, redefinição de
                senhas e revogação imediata de sessões.
              </p>
            </div>
            <Button
              variant={showCreateUser ? "outline" : "primary"}
              onClick={() => setShowCreateUser((prev) => !prev)}
            >
              {showCreateUser ? (
                <>
                  <X className="h-4 w-4" aria-hidden="true" />
                  Fechar Formulário
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Novo Usuário
                </>
              )}
            </Button>
          </div>

          {showCreateUser && (
            <Card className="border-civic-200">
              <CardHeader>
                <CardTitle>Cadastrar Novo Usuário</CardTitle>
                <CardDescription>
                  A conta será vinculada exclusivamente a esta Câmara (
                  {chamber.name}).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateUser} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Input
                      label="Nome Completo"
                      required
                      value={newUserForm.name}
                      onChange={(e) =>
                        setNewUserForm((prev) => ({
                          ...prev,
                          name: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="E-mail de Acesso"
                      type="email"
                      required
                      value={newUserForm.email}
                      onChange={(e) =>
                        setNewUserForm((prev) => ({
                          ...prev,
                          email: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Senha Inicial"
                      type="password"
                      required
                      minLength={8}
                      placeholder="Mínimo 8 caracteres"
                      value={newUserForm.password}
                      onChange={(e) =>
                        setNewUserForm((prev) => ({
                          ...prev,
                          password: e.target.value,
                        }))
                      }
                    />
                    <div className="space-y-1.5">
                      <label
                        htmlFor="new-user-role"
                        className="block text-sm font-semibold text-ink"
                      >
                        Perfil de Acesso (RBAC)
                      </label>
                      <select
                        id="new-user-role"
                        value={newUserForm.role}
                        onChange={(e) =>
                          setNewUserForm((prev) => ({
                            ...prev,
                            role: e.target.value as AppUserRole,
                          }))
                        }
                        className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink shadow-sm"
                      >
                        {assignableRoles.map((role) => (
                          <option key={role} value={role}>
                            {getRoleLabel(role)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Input
                      label="Telefone (opcional)"
                      value={newUserForm.phone}
                      onChange={(e) =>
                        setNewUserForm((prev) => ({
                          ...prev,
                          phone: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="CPF Mascarado LGPD (opcional)"
                      placeholder="***.123.456-**"
                      value={newUserForm.cpfMasked}
                      onChange={(e) =>
                        setNewUserForm((prev) => ({
                          ...prev,
                          cpfMasked: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setShowCreateUser(false)}
                      disabled={busy}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" variant="secondary" disabled={busy}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {busy ? "Cadastrando..." : "Criar Usuário"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Mobile Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              const isProtectedSuperAdmin =
                currentUserRole !== "SUPER_ADMIN" && user.role === "SUPER_ADMIN";
              return (
                <div
                  key={user.id}
                  className="space-y-3 rounded-2xl border border-line bg-surface-elevated p-4 shadow-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">
                        {user.name}{" "}
                        {isSelf && (
                          <Badge variant="navy" className="ml-1">
                            Você
                          </Badge>
                        )}
                      </p>
                      <p className="break-all text-xs text-ink-muted">
                        {user.email}
                      </p>
                    </div>
                    <Badge variant={user.isActive ? "green" : "red"} dot>
                      {user.isActive ? "Ativo" : "Inativo"}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="slate">{getRoleLabel(user.role)}</Badge>
                    {user.councilorProfile && (
                      <Badge variant="diamond">
                        Vereador: {user.councilorProfile.parliamentaryName}
                      </Badge>
                    )}
                  </div>

                  <p className="text-xs text-ink-muted">
                    Último acesso: {formatDateTimeBR(user.lastLoginAt)}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isProtectedSuperAdmin}
                      onClick={() => openEditUserModal(user)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {isProtectedSuperAdmin ? "Protegido" : "Editar / Senha"}
                    </Button>
                    <Button
                      size="sm"
                      variant={user.isActive ? "danger" : "success"}
                      disabled={busy || isSelf || isProtectedSuperAdmin}
                      onClick={() => handleToggleUserActive(user)}
                    >
                      {user.isActive ? "Desativar" : "Reativar"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabela Desktop (md+) */}
          <div className="hidden md:block">
            <DataTable caption="Usuários e perfis de acesso da Câmara">
              <TableHead>
                <tr>
                  <TableHeaderCell>Nome &amp; E-mail</TableHeaderCell>
                  <TableHeaderCell>Perfil de Acesso</TableHeaderCell>
                  <TableHeaderCell>Vínculo Parlamentar</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Último Acesso</TableHeaderCell>
                  <TableHeaderCell>Ações</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {users.map((user) => {
                  const isSelf = user.id === currentUserId;
                  const isProtectedSuperAdmin =
                    currentUserRole !== "SUPER_ADMIN" &&
                    user.role === "SUPER_ADMIN";
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="font-bold text-ink">
                            {user.name}{" "}
                            {isSelf && (
                              <Badge variant="navy" className="ml-1">
                                Você
                              </Badge>
                            )}
                          </p>
                          <p className="break-all text-xs text-ink-muted">
                            {user.email}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="slate">{getRoleLabel(user.role)}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        {user.councilorProfile ? (
                          <span className="font-medium text-ink">
                            {user.councilorProfile.parliamentaryName} (
                            {user.councilorProfile.party})
                          </span>
                        ) : (
                          <span className="text-ink-muted">Servidor / Sem vínculo</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={user.isActive ? "green" : "red"} dot>
                          {user.isActive ? "Ativo" : "Inativo"}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-ink-muted">
                        {formatDateTimeBR(user.lastLoginAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isProtectedSuperAdmin}
                            title={
                              isProtectedSuperAdmin
                                ? "Apenas outro Super Administrador pode editar esta conta."
                                : undefined
                            }
                            onClick={() => openEditUserModal(user)}
                          >
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                            {isProtectedSuperAdmin
                              ? "Protegido"
                              : "Editar / Senha"}
                          </Button>
                          <Button
                            size="sm"
                            variant={user.isActive ? "danger" : "success"}
                            disabled={busy || isSelf || isProtectedSuperAdmin}
                            title={
                              isSelf
                                ? "Você não pode desativar sua própria conta."
                                : isProtectedSuperAdmin
                                  ? "Conta protegida (Super Admin)."
                                  : undefined
                            }
                            onClick={() => handleToggleUserActive(user)}
                          >
                            {user.isActive ? "Desativar" : "Reativar"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </DataTable>
          </div>
        </section>
      )}

      {/* ABA 4: Vereadores & Mesa Diretora */}
      {activeTab === "councilors" && (
        <section
          id="panel-councilors"
          role="tabpanel"
          aria-labelledby="tab-councilors"
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-civic-950">
                Vereadores &amp; Mesa Diretora ({councilors.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Gerencie parlamentares, cargos da Mesa Diretora (máximo 1 Presidente
                ativo), liderança partidária (+1/3 na tribuna) e PIN de votação.
              </p>
            </div>
            <Button
              variant={showCreateCouncilor ? "outline" : "primary"}
              onClick={() => setShowCreateCouncilor((prev) => !prev)}
            >
              {showCreateCouncilor ? (
                <>
                  <X className="h-4 w-4" aria-hidden="true" />
                  Fechar Formulário
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Vincular Vereador
                </>
              )}
            </Button>
          </div>

          {showCreateCouncilor && (
            <Card className="border-civic-200">
              <CardHeader>
                <CardTitle>Vincular Usuário a Perfil de Vereador</CardTitle>
                <CardDescription>
                  Selecione um usuário desta Câmara que ainda não possua perfil
                  parlamentar cadastrado.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {unlinkedUsers.length === 0 ? (
                  <AlertBanner
                    variant="info"
                    title="Nenhum usuário disponível para vínculo"
                  >
                    Todos os usuários elegíveis desta Câmara já possuem perfil de
                    vereador. Crie uma nova conta na aba &ldquo;Usuários &amp;
                    Acessos&rdquo; antes de vincular.
                  </AlertBanner>
                ) : (
                  <form onSubmit={handleCreateCouncilor} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                        <label
                          htmlFor="new-councilor-user"
                          className="block text-sm font-semibold text-ink"
                        >
                          Usuário da Câmara
                        </label>
                        <select
                          id="new-councilor-user"
                          required
                          value={newCouncilorForm.userId}
                          onChange={(e) =>
                            setNewCouncilorForm((prev) => ({
                              ...prev,
                              userId: e.target.value,
                            }))
                          }
                          className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink shadow-sm"
                        >
                          <option value="">Selecione um usuário...</option>
                          {unlinkedUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({getRoleLabel(u.role)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <Input
                        label="Nome Parlamentar"
                        required
                        placeholder="Ex.: Ver. João da Silva"
                        value={newCouncilorForm.parliamentaryName}
                        onChange={(e) =>
                          setNewCouncilorForm((prev) => ({
                            ...prev,
                            parliamentaryName: e.target.value,
                          }))
                        }
                      />
                      <Input
                        label="Partido"
                        required
                        placeholder="Ex.: MDB"
                        value={newCouncilorForm.party}
                        onChange={(e) =>
                          setNewCouncilorForm((prev) => ({
                            ...prev,
                            party: e.target.value.toUpperCase(),
                          }))
                        }
                      />
                      <div className="space-y-1.5">
                        <label
                          htmlFor="new-councilor-board-role"
                          className="block text-sm font-semibold text-ink"
                        >
                          Cargo na Mesa Diretora
                        </label>
                        <select
                          id="new-councilor-board-role"
                          value={newCouncilorForm.boardRole}
                          onChange={(e) =>
                            setNewCouncilorForm((prev) => ({
                              ...prev,
                              boardRole: e.target.value as BoardRole,
                            }))
                          }
                          className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink shadow-sm"
                        >
                          {BOARD_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {labelPtBr(role)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Input
                        label="Legislatura (AAAA-AAAA)"
                        required
                        placeholder="2025-2028"
                        pattern="\d{4}-\d{4}"
                        value={newCouncilorForm.legislature}
                        onChange={(e) =>
                          setNewCouncilorForm((prev) => ({
                            ...prev,
                            legislature: e.target.value,
                          }))
                        }
                      />
                      <Input
                        label="PIN de Votação (4 a 8 dígitos, opcional)"
                        type="password"
                        inputMode="numeric"
                        pattern="\d{4,8}"
                        placeholder="4 a 8 dígitos numéricos"
                        value={newCouncilorForm.votingPin}
                        onChange={(e) =>
                          setNewCouncilorForm((prev) => ({
                            ...prev,
                            votingPin: e.target.value,
                          }))
                        }
                      />
                    </div>

                    <FileUploadField
                      category="councilor-photo"
                      label="Foto Oficial do Vereador (opcional)"
                      hint="Exibida no Portal da Transparência (PNTP 20.1), na página inicial e no Painel TV."
                      previewVariant="avatar"
                      value={newCouncilorForm.photoUrl}
                      onChange={(url) =>
                        setNewCouncilorForm((prev) => ({
                          ...prev,
                          photoUrl: url,
                        }))
                      }
                    />

                    <div className="space-y-1.5">
                      <label
                        htmlFor="new-councilor-bio"
                        className="block text-sm font-semibold text-ink"
                      >
                        Biografia Parlamentar (opcional — exibida no Portal PNTP
                        20.1)
                      </label>
                      <textarea
                        id="new-councilor-bio"
                        rows={3}
                        value={newCouncilorForm.biography}
                        onChange={(e) =>
                          setNewCouncilorForm((prev) => ({
                            ...prev,
                            biography: e.target.value,
                          }))
                        }
                        className="block w-full rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm text-ink shadow-sm"
                        placeholder="Resumo da trajetória pública e atuação parlamentar..."
                      />
                    </div>

                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-elevated px-4 py-2.5 text-sm font-medium text-ink">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-line text-civic-900"
                        checked={newCouncilorForm.isPartyLeader}
                        onChange={(e) =>
                          setNewCouncilorForm((prev) => ({
                            ...prev,
                            isPartyLeader: e.target.checked,
                          }))
                        }
                      />
                      <span>
                        Líder Partidário (+1/3 adicional no cronômetro oficial da
                        Tribuna)
                      </span>
                    </label>

                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        onClick={() => setShowCreateCouncilor(false)}
                        disabled={busy}
                      >
                        Cancelar
                      </Button>
                      <Button type="submit" variant="secondary" disabled={busy}>
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {busy ? "Salvando..." : "Cadastrar Vereador"}
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          )}

          {/* Mobile Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {councilors.map((c) => {
              const isProtectedSuperAdmin =
                currentUserRole !== "SUPER_ADMIN" &&
                c.user.role === "SUPER_ADMIN";
              return (
                <div
                  key={c.id}
                  className="space-y-3 rounded-2xl border border-line bg-surface-elevated p-4 shadow-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      {c.photoUrl?.trim() ? (
                        <Image
                          src={c.photoUrl.trim()}
                          alt={`Foto oficial de ${c.parliamentaryName}`}
                          width={40}
                          height={40}
                          unoptimized
                          className="h-10 w-10 shrink-0 rounded-full border border-line object-cover"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-civic-900 text-xs font-extrabold text-white"
                        >
                          {getInitials(c.parliamentaryName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-ink">{c.parliamentaryName}</p>
                        <p className="break-all text-xs text-ink-muted">
                          {c.user.name} • {c.user.email}
                        </p>
                      </div>
                    </div>
                    <Badge variant={c.isActive ? "green" : "red"} dot>
                      {c.isActive ? "Ativo" : "Inativo"}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge variant="navy">{c.party}</Badge>
                    <Badge
                      variant={
                        c.boardRole === "PRESIDENT" ? "diamond" : "slate"
                      }
                    >
                      {labelPtBr(c.boardRole)}
                    </Badge>
                    {c.isPartyLeader && (
                      <Badge variant="orange">Líder (+1/3)</Badge>
                    )}
                    <Badge variant="slate">{c.legislature}</Badge>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isProtectedSuperAdmin}
                    onClick={() => openEditCouncilorModal(c)}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    {isProtectedSuperAdmin ? "Protegido" : "Editar Parlamentar"}
                  </Button>
                </div>
              );
            })}
          </div>

          {/* Tabela Desktop (md+) */}
          <div className="hidden md:block">
            <DataTable caption="Vereadores e composição da Mesa Diretora">
              <TableHead>
                <tr>
                  <TableHeaderCell>Parlamentar &amp; Conta</TableHeaderCell>
                  <TableHeaderCell>Partido</TableHeaderCell>
                  <TableHeaderCell>Cargo na Mesa</TableHeaderCell>
                  <TableHeaderCell>Liderança</TableHeaderCell>
                  <TableHeaderCell>Legislatura</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Ações</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {councilors.map((c) => {
                  const isProtectedSuperAdmin =
                    currentUserRole !== "SUPER_ADMIN" &&
                    c.user.role === "SUPER_ADMIN";
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {c.photoUrl?.trim() ? (
                            <Image
                              src={c.photoUrl.trim()}
                              alt={`Foto oficial de ${c.parliamentaryName}`}
                              width={40}
                              height={40}
                              unoptimized
                              className="h-10 w-10 shrink-0 rounded-full border border-line object-cover"
                            />
                          ) : (
                            <div
                              aria-hidden="true"
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-civic-900 text-xs font-extrabold text-white"
                            >
                              {getInitials(c.parliamentaryName)}
                            </div>
                          )}
                          <div className="space-y-0.5">
                            <p className="font-bold text-ink">
                              {c.parliamentaryName}
                            </p>
                            <p className="break-all text-xs text-ink-muted">
                              {c.user.name} ({c.user.email})
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="navy">{c.party}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            c.boardRole === "PRESIDENT" ? "diamond" : "slate"
                          }
                        >
                          {labelPtBr(c.boardRole)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {c.isPartyLeader ? (
                          <Badge variant="orange">Líder (+1/3)</Badge>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs font-medium text-ink">
                        {c.legislature}
                      </TableCell>
                      <TableCell>
                        <Badge variant={c.isActive ? "green" : "red"} dot>
                          {c.isActive ? "Ativo" : "Inativo"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isProtectedSuperAdmin}
                          onClick={() => openEditCouncilorModal(c)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          {isProtectedSuperAdmin ? "Protegido" : "Editar"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </DataTable>
          </div>
        </section>
      )}

      {/* Modal Editar Usuário */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-modal-title"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface-elevated p-6 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-civic-800" aria-hidden="true" />
                  <h2
                    id="edit-user-modal-title"
                    className="text-lg font-bold text-ink"
                  >
                    Editar Usuário &amp; Senha
                  </h2>
                </div>
                <p className="mt-0.5 break-all text-xs text-ink-muted">
                  {editingUser.email}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Fechar edição de usuário"
                onClick={() => setEditingUser(null)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <form onSubmit={handleEditUserSubmit} className="mt-4 space-y-4">
              {editUserError && (
                <AlertBanner variant="danger" title="Não foi possível salvar">
                  {editUserError}
                </AlertBanner>
              )}

              {editingUser.id === currentUserId && (
                <AlertBanner
                  variant="info"
                  title="Editando sua própria conta"
                >
                  Por segurança, você não pode alterar seu próprio perfil de acesso
                  ou desativar a própria conta.
                </AlertBanner>
              )}

              <Input
                label="Nome Completo"
                required
                value={editUserForm.name}
                onChange={(e) =>
                  setEditUserForm((prev) => ({ ...prev, name: e.target.value }))
                }
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-user-role"
                  className="block text-sm font-semibold text-ink"
                >
                  Perfil de Acesso (RBAC)
                </label>
                <select
                  id="edit-user-role"
                  disabled={editingUser.id === currentUserId}
                  value={editUserForm.role}
                  onChange={(e) =>
                    setEditUserForm((prev) => ({
                      ...prev,
                      role: e.target.value as AppUserRole,
                    }))
                  }
                  className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>
                      {getRoleLabel(role)}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-2.5 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  disabled={editingUser.id === currentUserId}
                  checked={editUserForm.isActive}
                  onChange={(e) =>
                    setEditUserForm((prev) => ({
                      ...prev,
                      isActive: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-line text-civic-900 disabled:cursor-not-allowed"
                />
                <span>Conta ativa (desmarcar revoga sessões imediatamente)</span>
              </label>

              <Input
                label="Nova Senha (opcional)"
                type="password"
                placeholder="Deixe em branco para manter a senha atual"
                hint="Se preenchida (mín. 8 caracteres), todas as sessões ativas do usuário serão revogadas."
                value={editUserForm.newPassword}
                onChange={(e) =>
                  setEditUserForm((prev) => ({
                    ...prev,
                    newPassword: e.target.value,
                  }))
                }
              />

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setEditingUser(null)}
                  disabled={busy}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Salvando..." : "Salvar Usuário"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Vereador */}
      {editingCouncilor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-councilor-modal-title"
          onClick={() => setEditingCouncilor(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface-elevated p-6 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <h2
                  id="edit-councilor-modal-title"
                  className="text-lg font-bold text-ink"
                >
                  Editar Vereador &amp; Mesa Diretora
                </h2>
                <p className="mt-0.5 break-all text-xs text-ink-muted">
                  Usuário vinculado: {editingCouncilor.user.name} (
                  {editingCouncilor.user.email})
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Fechar edição de vereador"
                onClick={() => setEditingCouncilor(null)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <form
              onSubmit={handleEditCouncilorSubmit}
              className="mt-4 space-y-4"
            >
              {editCouncilorError && (
                <AlertBanner
                  variant="danger"
                  title="Atenção — Alteração não aplicada"
                >
                  {editCouncilorError}
                </AlertBanner>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Nome Parlamentar"
                  required
                  value={editCouncilorForm.parliamentaryName}
                  onChange={(e) =>
                    setEditCouncilorForm((prev) => ({
                      ...prev,
                      parliamentaryName: e.target.value,
                    }))
                  }
                />
                <Input
                  label="Partido"
                  required
                  value={editCouncilorForm.party}
                  onChange={(e) =>
                    setEditCouncilorForm((prev) => ({
                      ...prev,
                      party: e.target.value.toUpperCase(),
                    }))
                  }
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-councilor-board-role"
                    className="block text-sm font-semibold text-ink"
                  >
                    Cargo na Mesa Diretora
                  </label>
                  <select
                    id="edit-councilor-board-role"
                    value={editCouncilorForm.boardRole}
                    onChange={(e) =>
                      setEditCouncilorForm((prev) => ({
                        ...prev,
                        boardRole: e.target.value as BoardRole,
                      }))
                    }
                    className="block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 text-sm text-ink shadow-sm"
                  >
                    {BOARD_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {labelPtBr(role)}
                      </option>
                    ))}
                  </select>
                </div>
                <Input
                  label="Legislatura (AAAA-AAAA)"
                  required
                  pattern="\d{4}-\d{4}"
                  value={editCouncilorForm.legislature}
                  onChange={(e) =>
                    setEditCouncilorForm((prev) => ({
                      ...prev,
                      legislature: e.target.value,
                    }))
                  }
                />
              </div>

              <FileUploadField
                category="councilor-photo"
                entityId={editingCouncilor.id}
                label="Foto Oficial do Vereador"
                hint="Exibida no Portal da Transparência (PNTP 20.1), na página inicial e no Painel TV."
                previewVariant="avatar"
                value={editCouncilorForm.photoUrl}
                onChange={(url) => {
                  setEditCouncilorForm((prev) => ({ ...prev, photoUrl: url }));
                  setCouncilors((prev) =>
                    prev.map((c) =>
                      c.id === editingCouncilor.id ? { ...c, photoUrl: url } : c
                    )
                  );
                }}
              />

              <Input
                label="Redefinir PIN de Votação (4 a 8 dígitos, opcional)"
                type="password"
                inputMode="numeric"
                pattern="\d{4,8}"
                placeholder="Deixe em branco para manter o PIN atual"
                value={editCouncilorForm.votingPin}
                onChange={(e) =>
                  setEditCouncilorForm((prev) => ({
                    ...prev,
                    votingPin: e.target.value,
                  }))
                }
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-councilor-bio"
                  className="block text-sm font-semibold text-ink"
                >
                  Biografia Parlamentar
                </label>
                <textarea
                  id="edit-councilor-bio"
                  rows={3}
                  value={editCouncilorForm.biography}
                  onChange={(e) =>
                    setEditCouncilorForm((prev) => ({
                      ...prev,
                      biography: e.target.value,
                    }))
                  }
                  className="block w-full rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm text-ink shadow-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-2.5 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={editCouncilorForm.isPartyLeader}
                    onChange={(e) =>
                      setEditCouncilorForm((prev) => ({
                        ...prev,
                        isPartyLeader: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-line text-civic-900"
                  />
                  <span>Líder Partidário (+1/3 de tempo na Tribuna)</span>
                </label>

                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-2.5 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={editCouncilorForm.isActive}
                    onChange={(e) =>
                      setEditCouncilorForm((prev) => ({
                        ...prev,
                        isActive: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-line text-civic-900"
                  />
                  <span>Mandato parlamentar ativo</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setEditingCouncilor(null)}
                  disabled={busy}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Salvando..." : "Salvar Vereador"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

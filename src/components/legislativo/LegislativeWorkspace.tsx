"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FilePlus2,
  FileText,
  Gavel,
  Lock,
  Scale,
  Send,
  ShieldAlert,
  Unlock,
  Users,
} from "lucide-react";
import type { AppUserRole } from "@/lib/rbac";
import { hasPermission } from "@/lib/rbac";
import { formatDateBR, formatDateTimeBR } from "@/lib/format";
import {
  labelCommitteeMemberRole,
  labelPtBr,
  labelRegimeShort,
  labelSessionType,
} from "@/lib/labels";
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

export interface LegislativeWorkspaceProps {
  userRole: AppUserRole;
  userCouncilorId: string | null;
  chamberName: string;
  config: {
    councilorsCount: number;
    maxCommitteesPerCouncilor: number;
    presidentCanJoinCommittee: boolean;
    committeeAbsenceDismissalConsecutive: number;
    committeeAbsenceDismissalIntercalated: number;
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
  };
  councilors: Array<{
    id: string;
    parliamentaryName: string;
    party: string;
    boardRole: string;
    committeeMemberships: Array<{
      id: string;
      committee: { id: string; code: string; type: string };
    }>;
  }>;
  committees: Array<{
    id: string;
    code: string;
    name: string;
    description: string | null;
    type: string;
    isMandatoryFirst: boolean;
    members: Array<{
      id: string;
      role: string;
      consecutiveAbsences: number;
      intercalatedAbsences: number;
      councilor: {
        id: string;
        parliamentaryName: string;
        party: string;
        boardRole: string;
      };
    }>;
    reviews: Array<{
      id: string;
      status: string;
      opinionResult: string | null;
      opinionText: string | null;
      assignedAt: string;
      deadlineAt: string;
      viewDeadlineAt: string | null;
      avocatedAt: string | null;
      concludedAt: string | null;
      proposition: {
        id: string;
        protocolNumber: string;
        number: number;
        year: number;
        type: string;
        regime: string;
        status: string;
        summary: string;
      };
      rapporteur: { id: string; parliamentaryName: string; party: string } | null;
      viewRequestedBy: { id: string; parliamentaryName: string } | null;
      memberVotes: Array<{
        id: string;
        councilorId: string;
        vote: string;
        justification: string;
        votedAt: string;
        councilor: { id: string; parliamentaryName: string; party: string };
      }>;
    }>;
  }>;
  propositions: Array<{
    id: string;
    protocolNumber: string;
    number: number;
    year: number;
    type: string;
    origin: string;
    authorName: string;
    summary: string;
    fullText: string;
    attachmentUrl: string | null;
    regime: string;
    quorumType: string;
    requiredTurns: number;
    completedTurns: number;
    requiresCommitteeOpinion: boolean;
    status: string;
    agendaLockBypassed: boolean;
    agendaLockBypassReason: string | null;
    protocolledAt: string;
    dispatchedAt: string | null;
    approvedAt: string | null;
    autographNumber: string | null;
    autographSentAt: string | null;
    sanctionDeadlineAt: string | null;
    sanctionedOrVetoedAt: string | null;
    vetoReason: string | null;
    vetoJudgmentDeadlineAt: string | null;
    lawNumber: string | null;
    publishedAt: string | null;
    movements: Array<{
      id: string;
      stage: string;
      description: string;
      toStatus: string;
      createdAt: string;
    }>;
    committeeReviews: Array<{
      id: string;
      status: string;
      opinionResult: string | null;
      deadlineAt: string;
      committee: { id: string; code: string; name: string; isMandatoryFirst: boolean };
    }>;
    amendments: Array<{
      id: string;
      number: number;
      type: string;
      status: string;
      summary: string;
      authorCouncilor: { id: string; parliamentaryName: string };
    }>;
  }>;
  amendments: Array<{
    id: string;
    number: number;
    type: string;
    status: string;
    summary: string;
    text: string;
    createdAt: string;
    proposition: {
      id: string;
      protocolNumber: string;
      number: number;
      year: number;
      type: string;
      summary: string;
    };
    authorCouncilor: { id: string; parliamentaryName: string; party: string };
  }>;
  sessions: Array<{
    id: string;
    number: number;
    year: number;
    type: string;
    title: string;
    scheduledAt: string;
    status: string;
    agendaDeliveredAt: string | null;
    agendaItems: Array<{
      id: string;
      orderIndex: number;
      turnNumber: number;
      discussionType: string;
      quorumType: string;
      votingStatus: string;
      result: string | null;
      proposition: {
        id: string;
        protocolNumber: string;
        number: number;
        year: number;
        type: string;
        summary: string;
      };
      amendment: {
        id: string;
        number: number;
        type: string;
        summary: string;
      } | null;
    }>;
    minutes: { id: string; status: string; minutesNumber: number; year: number } | null;
  }>;
  minutes: Array<{
    id: string;
    minutesNumber: number;
    year: number;
    autoGeneratedContent: string;
    editedContent: string | null;
    pdfUrl: string | null;
    status: string;
    publishedAt: string | null;
    session: {
      id: string;
      number: number;
      year: number;
      type: string;
      title: string;
      scheduledAt: string;
      status: string;
    };
  }>;
}

type TabKey =
  | "protocolo"
  | "despacho"
  | "comissoes"
  | "emendas"
  | "pauta"
  | "atas"
  | "autografo";

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "protocolo", label: "1. Protocolo & Triagem", icon: FilePlus2 },
  { key: "despacho", label: "2. Despacho do Presidente", icon: Send },
  { key: "comissoes", label: "3. 4 Comissões", icon: Users },
  { key: "emendas", label: "4. Emendas", icon: BookOpen },
  { key: "pauta", label: "5. Pauta & Trava", icon: Lock },
  { key: "atas", label: "6. Atas & Dim. 20", icon: FileText },
  { key: "autografo", label: "7. Autógrafo & Sanção/Veto", icon: Scale },
];

const STATUS_VARIANT: Record<string, "green" | "yellow" | "orange" | "red" | "navy" | "slate" | "diamond"> = {
  PROTOCOLLED: "slate",
  TRIAGE: "yellow",
  AWAITING_DISPATCH: "yellow",
  READ_IN_EXPEDIENT: "navy",
  IN_COMMITTEES: "orange",
  READY_FOR_AGENDA: "green",
  IN_AGENDA: "diamond",
  APPROVED_FIRST_TURN: "diamond",
  APPROVED: "green",
  REJECTED: "red",
  ARCHIVED_UNCONSTITUTIONAL: "red",
  SENT_FOR_SANCTION: "navy",
  SANCTIONED: "green",
  PROMULGATED: "green",
  VETOED_PARTIAL: "orange",
  VETOED_TOTAL: "red",
  VETO_UPHELD: "red",
  VETO_OVERTURNED: "green",
  WITHDRAWN: "slate",
};

export function LegislativeWorkspace(props: LegislativeWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("protocolo");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "danger" | "warning" | "info";
    title: string;
    message: string;
  } | null>(null);

  // Protocolo form
  const [propType, setPropType] = useState("PL_LEGISLATIVE");
  const [propOrigin, setPropOrigin] = useState("LEGISLATIVE");
  const [propRegime, setPropRegime] = useState("ORDINARY");
  const [propAuthorCouncilorId, setPropAuthorCouncilorId] = useState(
    props.userCouncilorId || ""
  );
  const [propAuthorName, setPropAuthorName] = useState("");
  const [propSummary, setPropSummary] = useState("");
  const [propFullText, setPropFullText] = useState("");
  const [propAttachmentUrl, setPropAttachmentUrl] = useState<string | null>(null);
  const [selectedPropId, setSelectedPropId] = useState<string>(
    props.propositions[0]?.id ?? ""
  );

  // Despacho state
  const [dispatchPropId, setDispatchPropId] = useState<string>(
    props.propositions.find((p) =>
      ["PROTOCOLLED", "TRIAGE", "AWAITING_DISPATCH", "READ_IN_EXPEDIENT"].includes(p.status)
    )?.id ??
      props.propositions[0]?.id ??
      ""
  );
  const [dispatchCommittees, setDispatchCommittees] = useState<string[]>(["CLJRF", "CFO"]);
  const [dispatchNotes, setDispatchNotes] = useState("");

  // Comissões state
  const [memberCommitteeId, setMemberCommitteeId] = useState(
    props.committees[0]?.id ?? ""
  );
  const [memberCouncilorId, setMemberCouncilorId] = useState(
    props.councilors[0]?.id ?? ""
  );
  const [memberRole, setMemberRole] = useState("MEMBER");
  const [voteChoices, setVoteChoices] = useState<Record<string, string>>({});
  const [voteJustifications, setVoteJustifications] = useState<Record<string, string>>({});
  const [avocateReasonByReview, setAvocateReasonByReview] = useState<Record<string, string>>({});

  // Emendas state
  const [amendPropId, setAmendPropId] = useState(props.propositions[0]?.id ?? "");
  const [amendType, setAmendType] = useState("MODIFICATIVE");
  const [amendAuthorId, setAmendAuthorId] = useState(
    props.userCouncilorId || props.councilors[0]?.id || ""
  );
  const [amendSummary, setAmendSummary] = useState("");
  const [amendText, setAmendText] = useState("");

  // Pauta & Sessões state
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [newSessionDate, setNewSessionDate] = useState("");
  const [newSessionType, setNewSessionType] = useState("ORDINARY");
  const [agendaSessionId, setAgendaSessionId] = useState(
    props.sessions.find((s) => s.status !== "CLOSED")?.id ?? props.sessions[0]?.id ?? ""
  );
  const [agendaPropId, setAgendaPropId] = useState(props.propositions[0]?.id ?? "");
  const [agendaAmendmentId, setAgendaAmendmentId] = useState("");
  const [agendaTurnNumber, setAgendaTurnNumber] = useState<number>(1);
  const [overrideModal, setOverrideModal] = useState<{
    open: boolean;
    message: string;
    pendingCommittees: string[];
  }>({ open: false, message: "", pendingCommittees: [] });
  const [overrideLegalBasis, setOverrideLegalBasis] = useState<
    "DISPENSATION_ART_55_56" | "URGENCY_SPECIAL_ART_118"
  >("DISPENSATION_ART_55_56");
  const [overrideReason, setOverrideReason] = useState("");

  // Atas state
  const [minutesSessionId, setMinutesSessionId] = useState(
    props.sessions[0]?.id ?? ""
  );
  const [minutesDrafts, setMinutesDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const m of props.minutes) {
      initial[m.id] = m.editedContent ?? m.autoGeneratedContent;
    }
    return initial;
  });
  const [minutesPdfUrls, setMinutesPdfUrls] = useState<Record<string, string | null>>(() => {
    const initial: Record<string, string | null> = {};
    for (const m of props.minutes) {
      initial[m.id] = m.pdfUrl ?? null;
    }
    return initial;
  });

  // Autógrafo / Sanção / Veto state
  const [postVotePropId, setPostVotePropId] = useState(
    props.propositions.find((p) =>
      ["APPROVED", "SENT_FOR_SANCTION", "VETOED_PARTIAL", "VETOED_TOTAL", "CONTAS_PREFEITO"].includes(
        p.status
      )
    )?.id ??
      props.propositions[0]?.id ??
      ""
  );
  const [lawNumberInput, setLawNumberInput] = useState("");
  const [vetoReasonInput, setVetoReasonInput] = useState("");

  const canProtocol = hasPermission(props.userRole, "legislative:protocol");
  const canTriage = hasPermission(props.userRole, "legislative:triage");
  const canDispatch = hasPermission(props.userRole, "legislative:dispatch");
  const canCommitteeVote = hasPermission(props.userRole, "legislative:committee_vote");
  const canAvocate = hasPermission(props.userRole, "legislative:committee_avocate");
  const canCreateAmendment = hasPermission(props.userRole, "legislative:amendment_create");
  const canManageAgenda = hasPermission(props.userRole, "legislative:agenda_manage");
  const canOverrideLock = hasPermission(props.userRole, "legislative:agenda_lock_override");
  const canFinalizeMinutes = hasPermission(props.userRole, "plenary:minutes_finalize");
  const canUploadMinutesPdf =
    canFinalizeMinutes || canProtocol || canTriage || canManageAgenda;

  async function apiCall(
    url: string,
    method: "POST" | "PATCH",
    payload: Record<string, unknown>,
    successTitle: string,
    onSuccess?: (json: Record<string, unknown>) => void
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setFeedback({
          type: res.status === 409 ? "warning" : "danger",
          title: `Operação bloqueada (${res.status})`,
          message: String(json.error || "Não foi possível concluir a operação."),
        });
        return { ok: false, status: res.status, json };
      }

      setFeedback({
        type: "success",
        title: successTitle,
        message: "Registro gravado com trilha de auditoria imutável e sincronização PNTP.",
      });
      onSuccess?.(json);
      router.refresh();
      return { ok: true, status: res.status, json };
    } catch {
      setFeedback({
        type: "danger",
        title: "Erro de comunicação",
        message: "Falha ao conectar com o servidor legislativo.",
      });
      return { ok: false, status: 500, json: {} };
    } finally {
      setBusy(false);
    }
  }

  async function handleProtocolSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiCall(
      "/api/legislativo/propositions",
      "POST",
      {
        type: propType,
        origin: propOrigin,
        regime: propRegime,
        authorCouncilorId: propOrigin === "LEGISLATIVE" ? propAuthorCouncilorId || null : null,
        authorName: propAuthorName.trim() || undefined,
        summary: propSummary,
        fullText: propFullText,
        attachmentUrl: propAttachmentUrl?.trim() || null,
      },
      "Proposição protocolada"
    );

    if (res.ok) {
      const check = res.json.protocolCheck as
        | { lateForNextSession?: boolean; hoursUntilNextSession?: number; nextSessionNumber?: number }
        | undefined;
      if (check?.lateForNextSession) {
        setFeedback({
          type: "warning",
          title: "Protocolada com alerta de antecedência (RI Art. 102)",
          message: `Protocolo faltando ${check.hoursUntilNextSession}h para a Sessão nº ${check.nextSessionNumber} (mínimo ${props.config.protocolAdvanceHours}h). Marcada como fora do prazo para inclusão imediata.`,
        });
      }
      setPropSummary("");
      setPropFullText("");
      setPropAttachmentUrl(null);
    }
  }

  async function handleDispatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dispatchPropId) return;
    await apiCall(
      `/api/legislativo/propositions/${dispatchPropId}/dispatch`,
      "POST",
      {
        committeeCodes: dispatchCommittees,
        notes: dispatchNotes || undefined,
      },
      "Despacho do Presidente concluído"
    );
  }

  async function handleAddAgendaItem(bypass = false) {
    if (!agendaSessionId || !agendaPropId) return;
    const res = await apiCall(
      `/api/legislativo/sessions/${agendaSessionId}/agenda`,
      "POST",
      {
        propositionId: agendaPropId,
        amendmentId: agendaAmendmentId || null,
        turnNumber: agendaTurnNumber,
        bypassAgendaLock: bypass,
        overrideLegalBasis: bypass ? overrideLegalBasis : undefined,
        overrideReason: bypass ? overrideReason : undefined,
      },
      bypass ? "Pauta destravada com auditoria presidencial" : "Item incluído na Ordem do Dia"
    );

    if (!res.ok && res.status === 409 && res.json.requiresPresidentialOverride) {
      setOverrideModal({
        open: true,
        message: String(res.json.error || "Trava regimental ativa (RI Art. 111 §2º)."),
        pendingCommittees: Array.isArray(res.json.pendingCommittees)
          ? (res.json.pendingCommittees as string[])
          : [],
      });
    } else if (res.ok) {
      setOverrideModal({ open: false, message: "", pendingCommittees: [] });
      setOverrideReason("");
    }
  }

  async function handleRemoveMinutesPdf(minutesId: string, previousUrl: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const chamberParam =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("chamber")?.trim()
          : null;
      const deleteUrl = chamberParam
        ? `/api/uploads?chamber=${encodeURIComponent(chamberParam)}`
        : "/api/uploads";

      const res = await fetch(deleteUrl, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "minutes-pdf",
          entityId: minutesId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setMinutesPdfUrls((prev) => ({ ...prev, [minutesId]: previousUrl }));
        setFeedback({
          type: "danger",
          title: `Erro ao remover PDF (${res.status})`,
          message: String(json.error || "Não foi possível remover o PDF assinado da Ata."),
        });
        return;
      }

      setMinutesPdfUrls((prev) => ({ ...prev, [minutesId]: null }));
      setFeedback({
        type: "success",
        title: "PDF da Ata removido",
        message: "O PDF assinado foi removido da Ata e do Portal da Transparência com registro de auditoria.",
      });
      router.refresh();
    } catch {
      setMinutesPdfUrls((prev) => ({ ...prev, [minutesId]: previousUrl }));
      setFeedback({
        type: "danger",
        title: "Erro de comunicação",
        message: "Falha ao conectar com o servidor ao remover o PDF da Ata.",
      });
    } finally {
      setBusy(false);
    }
  }

  const selectedProposition =
    props.propositions.find((p) => p.id === selectedPropId) ?? props.propositions[0];

  const inCommitteeCount = props.propositions.filter((p) => p.status === "IN_COMMITTEES").length;
  const readyForAgendaCount = props.propositions.filter((p) =>
    ["READY_FOR_AGENDA", "IN_AGENDA"].includes(p.status)
  ).length;
  const publishedMinutesCount = props.minutes.filter(
    (m) => m.status === "FINALIZED_PUBLISHED"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="navy">Módulo Legislativo Integrado</Badge>
            <Badge variant="green">Dimensão 20 Automática</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-civic-950 sm:text-3xl">
            Sistema Legislativo — {props.chamberName}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Protocolo ({props.config.protocolAdvanceHours}h), Despacho, 4 Comissões (
            {props.config.committeeDeadlineOrdinaryDays}d/{props.config.committeeDeadlineUrgencyDays}d/
            {props.config.committeeDeadlineSpecialDays}d), Trava Regimental, Atas Semiautomáticas e
            Autógrafo.
          </p>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Total Proposições
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-civic-950 tabular-nums">
                {props.propositions.length}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-civic-50 text-civic-700 ring-1 ring-civic-200/80">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Em Comissões
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-amber-700 tabular-nums">
                {inCommitteeCount}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
              <Users className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Prontas / Em Pauta
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-legislative-800 tabular-nums">
                {readyForAgendaCount}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-legislative-700 ring-1 ring-emerald-200/80">
              <Gavel className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
        <Card className="hover:shadow-elevated">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Atas Publicadas (20.6)
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-sky-700 tabular-nums">
                {publishedMinutesCount}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 ring-1 ring-sky-200/80">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type} title={feedback.title}>
          {feedback.message}
        </AlertBanner>
      )}

      {/* Navegação por Abas — Segmented Control com scroll horizontal limpo no mobile */}
      <div className="rounded-2xl border border-line bg-surface-elevated p-1.5 shadow-card">
        <nav
          aria-label="Etapas do Processo Legislativo"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                  active
                    ? "bg-civic-900 text-white shadow-sm"
                    : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: PROTOCOLO & TRIAGEM */}
      {activeTab === "protocolo" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base">Novo Protocolo Digital (RI Art. 102)</CardTitle>
              <CardDescription>
                Validação automática da antecedência de {props.config.protocolAdvanceHours}h antes da
                próxima sessão agendada.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleProtocolSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prop-type"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Tipo de Matéria
                    </label>
                    <select
                      id="prop-type"
                      value={propType}
                      onChange={(e) => setPropType(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm text-ink"
                    >
                      <option value="PL_LEGISLATIVE">PL do Legislativo</option>
                      <option value="PL_EXECUTIVE">PL do Executivo</option>
                      <option value="PLC">Projeto de Lei Complementar</option>
                      <option value="EMENDA_LOM">Emenda à Lei Orgânica (2/3)</option>
                      <option value="DECRETO_LEGISLATIVO">Decreto Legislativo</option>
                      <option value="RESOLUCAO">Projeto de Resolução</option>
                      <option value="INDICACAO">Indicação</option>
                      <option value="REQUERIMENTO">Requerimento</option>
                      <option value="MOCAO">Moção</option>
                      <option value="CONTAS_PREFEITO">Contas do Prefeito (TCE)</option>
                      <option value="VETO">Veto do Executivo</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="prop-regime"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Regime de Tramitação
                    </label>
                    <select
                      id="prop-regime"
                      value={propRegime}
                      onChange={(e) => setPropRegime(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm text-ink"
                    >
                      <option value="ORDINARY">Ordinário ({props.config.committeeDeadlineOrdinaryDays}d)</option>
                      <option value="PRIORITY">Prioridade ({props.config.committeeDeadlineOrdinaryDays}d)</option>
                      <option value="URGENCY_SIMPLE">Urgência Simples ({props.config.committeeDeadlineUrgencyDays}d)</option>
                      <option value="URGENCY_SPECIAL">Urgência Especial ({props.config.committeeDeadlineUrgencyDays}d)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="prop-origin"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Origem
                    </label>
                    <select
                      id="prop-origin"
                      value={propOrigin}
                      onChange={(e) => setPropOrigin(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm text-ink"
                    >
                      <option value="LEGISLATIVE">Vereador / Legislativo</option>
                      <option value="EXECUTIVE">Prefeitura / Executivo</option>
                      <option value="BOARD">Mesa Diretora</option>
                      <option value="COMMITTEE">Comissão</option>
                      <option value="TCE">TCE-PI</option>
                    </select>
                  </div>

                  {propOrigin === "LEGISLATIVE" ? (
                    <div>
                      <label
                        htmlFor="prop-author-councilor"
                        className="mb-1 block text-xs font-semibold text-ink"
                      >
                        Vereador Autor
                      </label>
                      <select
                        id="prop-author-councilor"
                        value={propAuthorCouncilorId}
                        onChange={(e) => setPropAuthorCouncilorId(e.target.value)}
                        className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm text-ink"
                      >
                        <option value="">Selecionar...</option>
                        {props.councilors.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.parliamentaryName} ({c.party})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <Input
                      label="Nome do Autor / Órgão"
                      value={propAuthorName}
                      onChange={(e) => setPropAuthorName(e.target.value)}
                      placeholder="Ex: Prefeitura Municipal"
                    />
                  )}
                </div>

                <div>
                  <label
                    htmlFor="prop-summary"
                    className="mb-1 block text-xs font-semibold text-ink"
                  >
                    Ementa
                  </label>
                  <textarea
                    id="prop-summary"
                    rows={2}
                    required
                    value={propSummary}
                    onChange={(e) => setPropSummary(e.target.value)}
                    className="w-full rounded-lg border border-line bg-surface-elevated p-3 text-sm text-ink"
                    placeholder="Dispõe sobre..."
                  />
                </div>

                <div>
                  <label
                    htmlFor="prop-fulltext"
                    className="mb-1 block text-xs font-semibold text-ink"
                  >
                    Texto Integral
                  </label>
                  <textarea
                    id="prop-fulltext"
                    rows={4}
                    required
                    value={propFullText}
                    onChange={(e) => setPropFullText(e.target.value)}
                    className="w-full rounded-lg border border-line bg-surface-elevated p-3 text-sm text-ink"
                    placeholder="Art. 1º ..."
                  />
                </div>

                <FileUploadField
                  category="proposition-pdf"
                  label="PDF Oficial da Proposição (opcional)"
                  hint="Publicado na Transparência (PNTP 20.3) como documento oficial da matéria."
                  previewVariant="document"
                  disabled={busy || !canProtocol}
                  value={propAttachmentUrl}
                  onChange={setPropAttachmentUrl}
                />

                <Button type="submit" disabled={busy || !canProtocol} className="w-full">
                  <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                  Protocolar Proposição
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-4 lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Proposições Protocoladas e Triagem
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable caption="Lista de proposições legislativas">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Protocolo / Nº</TableHeaderCell>
                      <TableHeaderCell>Matéria &amp; Ementa</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Ações de Triagem</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {props.propositions.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedPropId(p.id)}
                            className="text-left font-bold text-civic-800 hover:underline"
                          >
                            {p.protocolNumber}
                          </button>
                          <div className="text-xs text-ink-muted">
                            {labelPtBr(p.type)} nº {p.number}/{p.year}
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="line-clamp-2 text-xs font-medium text-ink">{p.summary}</p>
                          <p className="mt-1 text-[11px] text-ink-muted">
                            Autor: {p.authorName} • Regime: {labelRegimeShort(p.regime)} ({p.requiredTurns} turno
                            {p.requiredTurns > 1 ? "s" : ""})
                          </p>
                          {p.attachmentUrl?.trim() && (
                            <a
                              href={p.attachmentUrl.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-civic-200 bg-civic-50 px-2 py-0.5 text-[11px] font-semibold text-civic-900 hover:bg-civic-100"
                            >
                              <FileText className="h-3 w-3" aria-hidden="true" />
                              Abrir PDF
                              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                            </a>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_VARIANT[p.status] ?? "slate"}>{labelPtBr(p.status)}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1.5">
                            {canTriage && p.status === "PROTOCOLLED" && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/legislativo/propositions/${p.id}`,
                                    "PATCH",
                                    { action: "TRIAGE" },
                                    "Proposição colocada em triagem"
                                  )
                                }
                              >
                                Triagem
                              </Button>
                            )}
                            {canTriage &&
                              (p.status === "PROTOCOLLED" || p.status === "TRIAGE") && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    apiCall(
                                      `/api/legislativo/propositions/${p.id}`,
                                      "PATCH",
                                      { action: "MARK_AWAITING_DISPATCH" },
                                      "Encaminhada ao Despacho do Presidente"
                                    )
                                  }
                                >
                                  P/ Despacho
                                </Button>
                              )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </DataTable>
              </CardContent>
            </Card>

            {selectedProposition && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-sm">
                      Histórico de Tramitação — {selectedProposition.protocolNumber}
                    </CardTitle>
                    {selectedProposition.attachmentUrl?.trim() && (
                      <a
                        href={selectedProposition.attachmentUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-civic-200 bg-civic-50 px-3 py-1.5 text-xs font-semibold text-civic-900 hover:bg-civic-100"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        Abrir PDF Oficial
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {selectedProposition.movements.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-start justify-between gap-2 rounded border border-line/60 px-3 py-2"
                    >
                      <div>
                        <span className="font-bold text-civic-900">{labelPtBr(m.stage)}</span>
                        <p className="text-ink-muted">{m.description}</p>
                      </div>
                      <span className="whitespace-nowrap text-ink-muted">
                        {formatDateTimeBR(m.createdAt)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DESPACHO DO PRESIDENTE */}
      {activeTab === "despacho" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Despacho do Presidente às Comissões Permanentes (RI Art. 57 §3º)
            </CardTitle>
            <CardDescription>
              A CLJRF é sempre incluída em 1º lugar. Prazos calculados automaticamente conforme o
              regime ({props.config.committeeDeadlineOrdinaryDays}d normal,{" "}
              {props.config.committeeDeadlineUrgencyDays}d urgência,{" "}
              {props.config.committeeDeadlineSpecialDays}d orçamento/códigos/contas).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!canDispatch && (
              <AlertBanner variant="info" title="Perfil somente leitura no despacho" className="mb-4">
                Somente o Presidente da Câmara (ou Super Admin) pode efetuar o despacho formal.
              </AlertBanner>
            )}
            <form onSubmit={handleDispatchSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="dispatch-prop"
                  className="mb-1 block text-sm font-semibold text-ink"
                >
                  Selecionar Proposição
                </label>
                <select
                  id="dispatch-prop"
                  value={dispatchPropId}
                  onChange={(e) => setDispatchPropId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm text-ink"
                >
                  {props.propositions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.protocolNumber} — {labelPtBr(p.type)} nº {p.number}/{p.year} ({labelPtBr(p.status)}) —{" "}
                      {p.summary.slice(0, 80)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold text-ink">
                  Comissões Destinatárias (ordem regimental):
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {props.committees.map((c) => {
                    const checked = c.isMandatoryFirst || dispatchCommittees.includes(c.code);
                    return (
                      <label
                        key={c.id}
                        className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-muted/40 p-3 text-xs font-semibold text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={c.isMandatoryFirst}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setDispatchCommittees((prev) =>
                                Array.from(new Set([...prev, c.code]))
                              );
                            } else {
                              setDispatchCommittees((prev) =>
                                prev.filter((item) => item !== c.code)
                              );
                            }
                          }}
                        />
                        <span>
                          {c.code} — {c.isMandatoryFirst ? "Obrigatória 1ª (Art. 57)" : c.name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <Input
                label="Observações do Despacho"
                value={dispatchNotes}
                onChange={(e) => setDispatchNotes(e.target.value)}
                placeholder="Ex: Encaminha-se em regime prioritário às comissões competentes."
              />

              <Button type="submit" disabled={busy || !canDispatch || !dispatchPropId}>
                <Send className="h-4 w-4" aria-hidden="true" />
                Assinar Despacho e Distribuir
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* TAB 3: 4 COMISSÕES PERMANENTES */}
      {activeTab === "comissoes" && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-2">
            {props.committees.map((committee) => (
              <Card key={committee.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">
                      {committee.code} — {committee.name}
                    </CardTitle>
                    {committee.isMandatoryFirst && (
                      <Badge variant="navy">1ª Obrigatória (Art. 57 §3º)</Badge>
                    )}
                  </div>
                  {committee.description && (
                    <CardDescription className="text-xs">{committee.description}</CardDescription>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-2">
                    {committee.members.map((m) => {
                      const art46Alert =
                        m.consecutiveAbsences >=
                          props.config.committeeAbsenceDismissalConsecutive ||
                        m.intercalatedAbsences >=
                          props.config.committeeAbsenceDismissalIntercalated;
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line/70 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold text-ink">
                              {m.councilor.parliamentaryName}
                            </span>{" "}
                            <span className="text-ink-muted">
                              ({m.councilor.party} • {labelCommitteeMemberRole(m.role)})
                            </span>
                            <div className="text-[11px] text-ink-muted">
                              Faltas: {m.consecutiveAbsences} consec. / {m.intercalatedAbsences}{" "}
                              interc.
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {art46Alert && (
                              <Badge variant="red">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                Alerta Art. 46
                              </Badge>
                            )}
                            {(canCommitteeVote || canManageAgenda) && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() =>
                                    apiCall(
                                      "/api/legislativo/committees/attendance",
                                      "POST",
                                      {
                                        committeeId: committee.id,
                                        councilorId: m.councilor.id,
                                        status: "PRESENT",
                                      },
                                      "Presença registrada na comissão"
                                    )
                                  }
                                >
                                  Presente
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={busy}
                                  onClick={() =>
                                    apiCall(
                                      "/api/legislativo/committees/attendance",
                                      "POST",
                                      {
                                        committeeId: committee.id,
                                        councilorId: m.councilor.id,
                                        status: "ABSENT",
                                      },
                                      "Falta registrada na comissão"
                                    )
                                  }
                                >
                                  Falta
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {canManageAgenda && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Composição de Comissões (RI Art. 40 §2º &amp; Art. 44 §2º)
                </CardTitle>
                <CardDescription>
                  Presidente da Câmara é impedido; limite máximo de{" "}
                  {props.config.maxCommitteesPerCouncilor} comissões permanentes por vereador.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-4">
                <select
                  aria-label="Comissão"
                  value={memberCommitteeId}
                  onChange={(e) => setMemberCommitteeId(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                >
                  {props.committees.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Vereador"
                  value={memberCouncilorId}
                  onChange={(e) => setMemberCouncilorId(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                >
                  {props.councilors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parliamentaryName} ({labelPtBr(c.boardRole)})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Função na comissão"
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                >
                  <option value="MEMBER">Membro</option>
                  <option value="RAPPORTEUR">Relator</option>
                  <option value="PRESIDENT">Presidente da Comissão</option>
                </select>
                <Button
                  disabled={busy}
                  onClick={() =>
                    apiCall(
                      "/api/legislativo/committees/members",
                      "POST",
                      {
                        action: "ADD",
                        committeeId: memberCommitteeId,
                        councilorId: memberCouncilorId,
                        role: memberRole,
                      },
                      "Composição da comissão atualizada"
                    )
                  }
                >
                  Designar Membro
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Fila de Pareceres, Votos Individuais, Vista e Avocação */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Pareceres, Votos Individuais, Pedido de Vista e Avocação (48h)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {props.committees.flatMap((c) =>
                c.reviews.map((rev) => ({ committee: c, review: rev }))
              ).map(({ committee, review }) => {
                const isMember = Boolean(
                  props.userCouncilorId &&
                    committee.members.some((m) => m.councilor.id === props.userCouncilorId)
                );
                const selectedVote = voteChoices[review.id] ?? "FAVORABLE";
                const justification = voteJustifications[review.id] ?? "";
                const avocateReason = avocateReasonByReview[review.id] ?? "";

                return (
                  <div
                    key={review.id}
                    className="space-y-3 rounded-xl border border-line p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="navy">{committee.code}</Badge>
                          <Badge
                            variant={
                              review.status === "CONCLUDED"
                                ? "green"
                                : review.status === "VIEW_REQUESTED"
                                ? "yellow"
                                : "orange"
                            }
                          >
                            {labelPtBr(review.status)}
                          </Badge>
                          {review.opinionResult && (
                            <Badge
                              variant={
                                review.opinionResult === "UNCONSTITUTIONAL_UNANIMOUS"
                                  ? "red"
                                  : "diamond"
                              }
                            >
                              {labelPtBr(review.opinionResult)}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 font-bold text-ink">
                          {review.proposition.protocolNumber} — {review.proposition.summary}
                        </p>
                        <p className="text-ink-muted">
                          Relator: {review.rapporteur?.parliamentaryName ?? "Não designado"} •
                          Prazo: {formatDateBR(review.deadlineAt)}
                          {review.viewDeadlineAt
                            ? ` • Vista até ${formatDateBR(review.viewDeadlineAt)}`
                            : ""}
                        </p>
                      </div>

                      <a
                        href={`/api/legislativo/propositions/${review.proposition.id}/export?type=opinion&reviewId=${review.id}&format=pdf`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface-muted px-3 py-1.5 font-semibold text-ink hover:bg-slate-200"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        PDF Parecer
                      </a>
                    </div>

                    {review.memberVotes.length > 0 && (
                      <div className="space-y-1 rounded-lg bg-surface-muted/60 p-3">
                        <p className="font-bold text-ink">Votos Individuais Registrados:</p>
                        {review.memberVotes.map((mv) => (
                          <div key={mv.id} className="text-ink-muted">
                            <strong className="text-ink">{mv.councilor.parliamentaryName}</strong>:{" "}
                            <span className="font-semibold">{labelPtBr(mv.vote)}</span> — &ldquo;
                            {mv.justification}&rdquo;
                          </div>
                        ))}
                      </div>
                    )}

                    {review.status !== "CONCLUDED" && review.status !== "DISPENSED_BY_PLENARY" && (
                      <div className="grid gap-3 pt-1 lg:grid-cols-12">
                        {canCommitteeVote && (isMember || props.userRole === "SUPER_ADMIN") && (
                          <div className="flex flex-wrap items-center gap-2 lg:col-span-7">
                            <select
                              aria-label="Voto na comissão"
                              value={selectedVote}
                              onChange={(e) =>
                                setVoteChoices((prev) => ({
                                  ...prev,
                                  [review.id]: e.target.value,
                                }))
                              }
                              className="min-h-[44px] rounded-lg border border-line bg-surface-elevated px-2.5 text-xs"
                            >
                              <option value="FAVORABLE">Favorável</option>
                              <option value="FAVORABLE_WITH_AMENDMENT">
                                Favorável c/ Emenda
                              </option>
                              <option value="CONTRARY">Contrário</option>
                              <option value="SEPARATE_VOTE">Voto em Separado</option>
                              <option value="ABSTENTION">Abstenção</option>
                            </select>
                            <input
                              type="text"
                              aria-label="Justificativa do voto"
                              placeholder="Fundamentação obrigatória do voto..."
                              value={justification}
                              onChange={(e) =>
                                setVoteJustifications((prev) => ({
                                  ...prev,
                                  [review.id]: e.target.value,
                                }))
                              }
                              className="min-h-[44px] flex-1 rounded-lg border border-line bg-surface-elevated px-3 text-xs"
                            />
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                apiCall(
                                  `/api/legislativo/committees/reviews/${review.id}/vote`,
                                  "POST",
                                  {
                                    vote: selectedVote,
                                    justification,
                                  },
                                  "Voto em comissão registrado"
                                )
                              }
                            >
                              Votar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                apiCall(
                                  `/api/legislativo/committees/reviews/${review.id}/view-request`,
                                  "POST",
                                  {},
                                  "Pedido de vista concedido (+3 dias)"
                                )
                              }
                            >
                              Pedir Vista
                            </Button>
                          </div>
                        )}

                        {canAvocate && (
                          <div className="flex flex-wrap items-center gap-2 lg:col-span-5">
                            <input
                              type="text"
                              aria-label="Motivo da avocação"
                              placeholder="Motivo da avocação (48h)..."
                              value={avocateReason}
                              onChange={(e) =>
                                setAvocateReasonByReview((prev) => ({
                                  ...prev,
                                  [review.id]: e.target.value,
                                }))
                              }
                              className="min-h-[44px] flex-1 rounded-lg border border-line bg-surface-elevated px-3 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busy}
                              onClick={() =>
                                apiCall(
                                  `/api/legislativo/committees/reviews/${review.id}/avocate`,
                                  "POST",
                                  { reason: avocateReason },
                                  "Relatoria avocada pela Presidência"
                                )
                              }
                            >
                              Avocar (48h)
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: EMENDAS */}
      {activeTab === "emendas" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base">Protocolar Emenda (RI Art. 53 §2º)</CardTitle>
              <CardDescription>
                Emendas tramitam com prazo de urgência ({props.config.committeeDeadlineUrgencyDays}{" "}
                dias) e vedam pedido de vista.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <label htmlFor="amend-prop" className="mb-1 block text-xs font-semibold text-ink">
                  Proposição Principal
                </label>
                <select
                  id="amend-prop"
                  value={amendPropId}
                  onChange={(e) => setAmendPropId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                >
                  {props.propositions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.protocolNumber} — {p.summary.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="amend-type" className="mb-1 block text-xs font-semibold text-ink">
                    Tipo de Emenda
                  </label>
                  <select
                    id="amend-type"
                    value={amendType}
                    onChange={(e) => setAmendType(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                  >
                    <option value="SUPPRESSIVE">Supressiva</option>
                    <option value="MODIFICATIVE">Modificativa</option>
                    <option value="ADDITIVE">Aditiva</option>
                    <option value="SUBSTITUTIVE">Substitutiva</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="amend-author"
                    className="mb-1 block text-xs font-semibold text-ink"
                  >
                    Autor
                  </label>
                  <select
                    id="amend-author"
                    value={amendAuthorId}
                    onChange={(e) => setAmendAuthorId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                  >
                    {props.councilors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parliamentaryName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <Input
                label="Resumo da Emenda"
                value={amendSummary}
                onChange={(e) => setAmendSummary(e.target.value)}
                placeholder="Altera o art. 2º para..."
              />
              <div>
                <label htmlFor="amend-text" className="mb-1 block text-xs font-semibold text-ink">
                  Texto da Emenda
                </label>
                <textarea
                  id="amend-text"
                  rows={3}
                  value={amendText}
                  onChange={(e) => setAmendText(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface-elevated p-3 text-sm"
                />
              </div>
              <Button
                disabled={busy || !canCreateAmendment}
                className="w-full"
                onClick={() =>
                  apiCall(
                    "/api/legislativo/amendments",
                    "POST",
                    {
                      propositionId: amendPropId,
                      type: amendType,
                      authorCouncilorId: amendAuthorId,
                      summary: amendSummary,
                      text: amendText,
                    },
                    "Emenda protocolada com prazo de 5 dias",
                    () => {
                      setAmendSummary("");
                      setAmendText("");
                    }
                  )
                }
              >
                Protocolar Emenda
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base">Emendas Apresentadas</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable caption="Emendas legislativas">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Emenda</TableHeaderCell>
                    <TableHeaderCell>Proposição</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Ação</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {props.amendments.map((am) => (
                    <TableRow key={am.id}>
                      <TableCell>
                        <p className="font-bold text-ink">
                          Emenda nº {am.number} ({labelPtBr(am.type)})
                        </p>
                        <p className="text-xs text-ink-muted">{am.summary}</p>
                        <p className="text-[11px] text-ink-muted">
                          Autor: {am.authorCouncilor.parliamentaryName}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {am.proposition.protocolNumber}
                      </TableCell>
                      <TableCell>
                        <Badge variant={am.status === "APPROVED" ? "green" : "orange"}>
                          {labelPtBr(am.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {(canCommitteeVote || canManageAgenda) && am.status === "IN_COMMITTEE" && (
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="success"
                              disabled={busy}
                              onClick={() =>
                                apiCall(
                                  `/api/legislativo/amendments/${am.id}`,
                                  "PATCH",
                                  { status: "APPROVED" },
                                  "Emenda aprovada"
                                )
                              }
                            >
                              Aprovar
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busy}
                              onClick={() =>
                                apiCall(
                                  `/api/legislativo/amendments/${am.id}`,
                                  "PATCH",
                                  { status: "REJECTED" },
                                  "Emenda rejeitada"
                                )
                              }
                            >
                              Rejeitar
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </DataTable>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: PAUTA & TRAVA REGIMENTAL */}
      {activeTab === "pauta" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Agendar Sessão &amp; Entrega Digital 24h</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Input
                  label="Título da Sessão"
                  value={newSessionTitle}
                  onChange={(e) => setNewSessionTitle(e.target.value)}
                  placeholder="3ª Sessão Ordinária de 2026"
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Data e Hora"
                    type="datetime-local"
                    value={newSessionDate}
                    onChange={(e) => setNewSessionDate(e.target.value)}
                  />
                  <div>
                    <label
                      htmlFor="session-type"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Tipo
                    </label>
                    <select
                      id="session-type"
                      value={newSessionType}
                      onChange={(e) => setNewSessionType(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                    >
                      <option value="ORDINARY">Ordinária</option>
                      <option value="EXTRAORDINARY">Extraordinária</option>
                      <option value="SOLEMN">Solene</option>
                      <option value="SPECIAL">Especial</option>
                    </select>
                  </div>
                </div>
                <Button
                  disabled={busy || !canManageAgenda || !newSessionTitle || !newSessionDate}
                  className="w-full"
                  onClick={() =>
                    apiCall(
                      "/api/legislativo/sessions",
                      "POST",
                      {
                        title: newSessionTitle,
                        type: newSessionType,
                        scheduledAt: new Date(newSessionDate).toISOString(),
                      },
                      "Sessão legislativa agendada",
                      () => {
                        setNewSessionTitle("");
                        setNewSessionDate("");
                      }
                    )
                  }
                >
                  <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                  Agendar Sessão
                </Button>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">
                  Montador de Pauta com Trava Regimental (RI Art. 111 §2º)
                </CardTitle>
                <CardDescription>
                  Proposições sem pareceres concluídos ficam bloqueadas, salvo dispensa formal
                  auditada pelo Presidente.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="agenda-session"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Sessão de Destino
                    </label>
                    <select
                      id="agenda-session"
                      value={agendaSessionId}
                      onChange={(e) => setAgendaSessionId(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                    >
                      {props.sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.number}ª {labelSessionType(s.type)}/{s.year} ({labelPtBr(s.status)}) — {formatDateBR(s.scheduledAt)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="agenda-prop"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Proposição
                    </label>
                    <select
                      id="agenda-prop"
                      value={agendaPropId}
                      onChange={(e) => setAgendaPropId(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                    >
                      {props.propositions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.protocolNumber} — {labelPtBr(p.type)} ({labelPtBr(p.status)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="agenda-turn"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Turno de Discussão
                    </label>
                    <select
                      id="agenda-turn"
                      value={agendaTurnNumber}
                      onChange={(e) => setAgendaTurnNumber(Number(e.target.value))}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                    >
                      <option value={1}>1º Turno / Discussão Única</option>
                      <option value={2}>2º Turno (sessão distinta — Art. 144 §1º)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="agenda-amend"
                      className="mb-1 block text-xs font-semibold text-ink"
                    >
                      Emenda (opcional)
                    </label>
                    <select
                      id="agenda-amend"
                      value={agendaAmendmentId}
                      onChange={(e) => setAgendaAmendmentId(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                    >
                      <option value="">Pautar Proposição Principal</option>
                      {props.amendments
                        .filter((a) => a.proposition.id === agendaPropId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            Emenda nº {a.number} ({labelPtBr(a.type)})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={busy || !canManageAgenda}
                    onClick={() => handleAddAgendaItem(false)}
                  >
                    <Gavel className="h-4 w-4" aria-hidden="true" />
                    Incluir na Ordem do Dia
                  </Button>
                  {agendaSessionId && (
                    <Button
                      variant="outline"
                      disabled={busy || !canManageAgenda}
                      onClick={() =>
                        apiCall(
                          `/api/legislativo/sessions/${agendaSessionId}/deliver-agenda`,
                          "POST",
                          {},
                          "Entrega digital (24h) da pauta registrada"
                        )
                      }
                    >
                      Registrar Entrega Digital 24h
                    </Button>
                  )}
                </div>

                {overrideModal.open && (
                  <div
                    role="dialog"
                    aria-label="Destravamento excepcional de pauta"
                    className="space-y-3 rounded-xl border-2 border-amber-500 bg-amber-50 p-4 text-sm text-amber-950"
                  >
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                      <div>
                        <p className="font-bold">Trava Regimental Ativa — Dispensa Auditada</p>
                        <p className="text-xs">{overrideModal.message}</p>
                      </div>
                    </div>
                    {canOverrideLock ? (
                      <>
                        <select
                          aria-label="Base legal da dispensa"
                          value={overrideLegalBasis}
                          onChange={(e) =>
                            setOverrideLegalBasis(
                              e.target.value as
                                | "DISPENSATION_ART_55_56"
                                | "URGENCY_SPECIAL_ART_118"
                            )
                          }
                          className="min-h-[44px] w-full rounded-lg border border-amber-400 bg-white px-3 text-xs"
                        >
                          <option value="DISPENSATION_ART_55_56">
                            Dispensa de Parecer pelo Plenário (RI Art. 55–56)
                          </option>
                          <option value="URGENCY_SPECIAL_ART_118">
                            Urgência Especial / Parecer Conjunto (RI Art. 118 §2º)
                          </option>
                        </select>
                        <Input
                          label="Justificativa Obrigatória do Presidente"
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          placeholder="Fundamentação da dispensa ou urgência especial..."
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="danger"
                            disabled={busy || overrideReason.trim().length < 5}
                            onClick={() => handleAddAgendaItem(true)}
                          >
                            <Unlock className="h-4 w-4" aria-hidden="true" />
                            Confirmar Destravamento Auditado
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() =>
                              setOverrideModal({ open: false, message: "", pendingCommittees: [] })
                            }
                          >
                            Cancelar
                          </Button>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs font-semibold">
                        Apenas o Presidente da Câmara pode executar o destravamento auditado.
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pautas das Sessões</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {props.sessions.map((s) => (
                <div key={s.id} className="rounded-lg border border-line p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-civic-950">{s.title}</p>
                      <p className="text-xs text-ink-muted">
                        Prevista: {formatDateTimeBR(s.scheduledAt)} • Entrega digital 24h:{" "}
                        {s.agendaDeliveredAt ? formatDateTimeBR(s.agendaDeliveredAt) : "Pendente"}
                      </p>
                    </div>
                    <Badge variant={s.status === "CLOSED" ? "slate" : "green"}>{labelPtBr(s.status)}</Badge>
                  </div>
                  {s.agendaItems.length === 0 ? (
                    <p className="text-xs text-ink-muted">Sem itens incluídos na Ordem do Dia.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {s.agendaItems.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-surface-muted/60 px-3 py-2"
                        >
                          <span>
                            <strong>#{item.orderIndex}</strong> ({item.turnNumber}º turno •{" "}
                            {labelPtBr(item.quorumType)}) — {item.proposition.protocolNumber}
                            {item.amendment
                              ? ` [Emenda nº ${item.amendment.number}]`
                              : ""}{" "}
                            — {item.proposition.summary}
                          </span>
                          <Badge variant="navy">{labelPtBr(item.result ?? item.votingStatus)}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 6: ATAS SEMIAUTOMÁTICAS & DIMENSÃO 20 */}
      {activeTab === "atas" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Gerador Semiautomático de Ata &amp; Publicação na Dimensão 20
              </CardTitle>
              <CardDescription>
                Ao finalizar a Ata, os critérios 20.3, 20.4, 20.6, 20.7, 20.9 e 20.11 são
                automaticamente publicados e atualizados no Motor PNTP 2026.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1">
                <label
                  htmlFor="minutes-session"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Sessão para Gerar Minuta de Ata
                </label>
                <select
                  id="minutes-session"
                  value={minutesSessionId}
                  onChange={(e) => setMinutesSessionId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                >
                  {props.sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.number}ª {labelSessionType(s.type)}/{s.year} — {s.title}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                disabled={busy || !canFinalizeMinutes || !minutesSessionId}
                onClick={() =>
                  apiCall(
                    "/api/legislativo/minutes/generate",
                    "POST",
                    { sessionId: minutesSessionId },
                    "Minuta de Ata gerada automaticamente",
                    (json) => {
                      const created = json.minutes as
                        | { id: string; autoGeneratedContent: string }
                        | undefined;
                      if (created) {
                        setMinutesDrafts((prev) => ({
                          ...prev,
                          [created.id]: created.autoGeneratedContent,
                        }));
                      }
                    }
                  )
                }
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                Gerar Ata Semiautomática
              </Button>
            </CardContent>
          </Card>

          <div className="space-y-4">
            {props.minutes.map((m) => {
              const currentPdfUrl =
                m.id in minutesPdfUrls ? minutesPdfUrls[m.id] : m.pdfUrl;
              return (
                <Card key={m.id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">
                          Ata nº {m.minutesNumber}/{m.year} — {m.session.title}
                        </CardTitle>
                        <CardDescription>
                          {m.publishedAt
                            ? `Publicada na Transparência em ${formatDateTimeBR(m.publishedAt)}`
                            : "Minuta em revisão interna"}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={m.status === "FINALIZED_PUBLISHED" ? "green" : "yellow"}>
                          {labelPtBr(m.status)}
                        </Badge>
                        {currentPdfUrl?.trim() && (
                          <a
                            href={currentPdfUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-civic-200 bg-civic-50 px-3 py-1.5 text-xs font-semibold text-civic-900 hover:bg-civic-100"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            Abrir PDF Assinado
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        <a
                          href={`/api/legislativo/minutes/${m.id}/export?format=pdf`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-200"
                        >
                          Exportar PDF
                        </a>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <textarea
                      aria-label={`Texto da Ata ${m.minutesNumber}/${m.year}`}
                      rows={8}
                      value={minutesDrafts[m.id] ?? m.editedContent ?? m.autoGeneratedContent}
                      onChange={(e) =>
                        setMinutesDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-line bg-surface-elevated p-3 font-mono text-xs text-ink"
                    />

                    <FileUploadField
                      category="minutes-pdf"
                      entityId={m.id}
                      label="PDF Assinado da Ata (opcional)"
                      hint="Pode ser anexado antes ou após a publicação para exibição oficial no Portal da Transparência (PNTP 20.6)."
                      previewVariant="document"
                      disabled={busy || !canUploadMinutesPdf}
                      value={currentPdfUrl ?? null}
                      onChange={(url) => {
                        if (url === null) {
                          if (currentPdfUrl?.trim()) {
                            void handleRemoveMinutesPdf(m.id, currentPdfUrl);
                          } else {
                            setMinutesPdfUrls((prev) => ({ ...prev, [m.id]: null }));
                          }
                          return;
                        }
                        setMinutesPdfUrls((prev) => ({ ...prev, [m.id]: url }));
                        router.refresh();
                      }}
                    />

                    {canFinalizeMinutes && m.status !== "FINALIZED_PUBLISHED" && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          apiCall(
                            `/api/legislativo/minutes/${m.id}/finalize`,
                            "POST",
                            {
                              editedContent:
                                minutesDrafts[m.id] ?? m.editedContent ?? m.autoGeneratedContent,
                              pdfUrl: currentPdfUrl?.trim() || null,
                            },
                            "Ata finalizada e publicada automaticamente na Dimensão 20"
                          )
                        }
                      >
                        <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                        Finalizar e Publicar na Transparência
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 7: AUTÓGRAFO, SANÇÃO & VETO */}
      {activeTab === "autografo" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Autógrafo, Sanção, Veto &amp; Prazos Pós-Votação (LOM Art. 58, 63 §9º, 21 §1º)
            </CardTitle>
            <CardDescription>
              Autógrafo em até {props.config.autographDeadlineBusinessDays} dias úteis; Sanção/Veto
              em {props.config.sanctionVetoDeadlineBusinessDays} dias úteis; Julgamento de Veto em{" "}
              {props.config.vetoJudgmentDeadlineDays} dias; Diário Oficial em{" "}
              {props.config.officialGazetteDeadlineDays} dias.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="postvote-prop"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Selecionar Proposição
                </label>
                <select
                  id="postvote-prop"
                  value={postVotePropId}
                  onChange={(e) => setPostVotePropId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-line bg-surface-elevated px-3 text-sm"
                >
                  {props.propositions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.protocolNumber} — {labelPtBr(p.type)} nº {p.number}/{p.year} ({labelPtBr(p.status)})
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Número da Lei / Decreto / Resolução"
                value={lawNumberInput}
                onChange={(e) => setLawNumberInput(e.target.value)}
                placeholder="Ex: Lei Ordinária nº 412/2026"
              />
            </div>

            <div>
              <label htmlFor="veto-reason" className="mb-1 block text-xs font-semibold text-ink">
                Razões do Veto (obrigatório quando houver Veto Parcial ou Total)
              </label>
              <textarea
                id="veto-reason"
                rows={3}
                value={vetoReasonInput}
                onChange={(e) => setVetoReasonInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface-elevated p-3 text-sm"
                placeholder="Razões jurídicas ou de interesse público apresentadas pelo Executivo..."
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy || !canManageAgenda || !postVotePropId}
                onClick={() =>
                  apiCall(
                    `/api/legislativo/propositions/${postVotePropId}/autograph`,
                    "POST",
                    {},
                    "Autógrafo expedido ao Poder Executivo"
                  )
                }
              >
                Expedir Autógrafo (10d úteis)
              </Button>
              <Button
                variant="success"
                disabled={busy || !canManageAgenda || !postVotePropId}
                onClick={() =>
                  apiCall(
                    `/api/legislativo/propositions/${postVotePropId}/sanction-veto`,
                    "POST",
                    {
                      outcome: "SANCTIONED",
                      lawNumber: lawNumberInput || undefined,
                    },
                    "Sanção registrada e publicada na Dimensão 20 (20.2 / 20.8)"
                  )
                }
              >
                Registrar Sanção
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !canManageAgenda || !postVotePropId}
                onClick={() =>
                  apiCall(
                    `/api/legislativo/propositions/${postVotePropId}/sanction-veto`,
                    "POST",
                    {
                      outcome: "PROMULGATED",
                      lawNumber: lawNumberInput || undefined,
                    },
                    "Promulgação registrada e publicada na Dimensão 20"
                  )
                }
              >
                Promulgar (Câmara)
              </Button>
              <Button
                variant="danger"
                disabled={busy || !canManageAgenda || !postVotePropId}
                onClick={() =>
                  apiCall(
                    `/api/legislativo/propositions/${postVotePropId}/sanction-veto`,
                    "POST",
                    {
                      outcome: "VETOED_TOTAL",
                      vetoReason: vetoReasonInput,
                    },
                    "Veto Total registrado (prazo 30d aberto)"
                  )
                }
              >
                Registrar Veto Total
              </Button>
              {postVotePropId && (
                <a
                  href={`/api/legislativo/propositions/${postVotePropId}/export?type=autograph&format=pdf`}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-surface-muted px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-200"
                >
                  Exportar Autógrafo (PDF)
                </a>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

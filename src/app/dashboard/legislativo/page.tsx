import React from "react";
import { requireRole } from "@/lib/auth";
import { getRequiredRolesForPath } from "@/lib/rbac";
import { extractRegimentConfig } from "@/lib/legislative/regiment-helpers";
import { getLegislativeWorkspaceData } from "@/lib/legislative/service";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { LegislativeWorkspace } from "@/components/legislativo/LegislativeWorkspace";

export const dynamic = "force-dynamic";

export default async function LegislativoDashboardPage() {
  const allowedRoles = getRequiredRolesForPath("/dashboard/legislativo") ?? [
    "SUPER_ADMIN",
    "CHAMBER_ADMIN",
    "PRESIDENT",
    "BOARD_MEMBER",
    "COUNCILOR",
    "LEGISLATIVE_SECRETARY",
    "LEGAL_COUNSEL",
    "INTERNAL_CONTROL",
  ];
  const session = await requireRole(allowedRoles);

  const data = await getLegislativeWorkspaceData(session.chamberId);
  const config = extractRegimentConfig(data.chamber?.regimentConfig);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Início", href: "/" },
          { label: "Painel Interno", href: "/dashboard" },
          { label: "Sistema Legislativo" },
        ]}
      />

      <LegislativeWorkspace
        userRole={session.role}
        userCouncilorId={session.councilorId}
        chamberName={data.chamber?.name ?? "Câmara Municipal"}
        config={config}
        councilors={data.councilors.map((c) => ({
          id: c.id,
          parliamentaryName: c.parliamentaryName,
          party: c.party,
          boardRole: c.boardRole,
          committeeMemberships: c.committeeMemberships.map((m) => ({
            id: m.id,
            committee: m.committee,
          })),
        }))}
        committees={data.committees.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          description: c.description,
          type: c.type,
          isMandatoryFirst: c.isMandatoryFirst,
          members: c.members.map((m) => ({
            id: m.id,
            role: m.role,
            consecutiveAbsences: m.consecutiveAbsences,
            intercalatedAbsences: m.intercalatedAbsences,
            councilor: m.councilor,
          })),
          reviews: c.reviews.map((r) => ({
            id: r.id,
            status: r.status,
            opinionResult: r.opinionResult,
            opinionText: r.opinionText,
            assignedAt: r.assignedAt.toISOString(),
            deadlineAt: r.deadlineAt.toISOString(),
            viewDeadlineAt: r.viewDeadlineAt ? r.viewDeadlineAt.toISOString() : null,
            avocatedAt: r.avocatedAt ? r.avocatedAt.toISOString() : null,
            concludedAt: r.concludedAt ? r.concludedAt.toISOString() : null,
            proposition: r.proposition,
            rapporteur: r.rapporteur,
            viewRequestedBy: r.viewRequestedBy,
            memberVotes: r.memberVotes.map((mv) => ({
              id: mv.id,
              councilorId: mv.councilorId,
              vote: mv.vote,
              justification: mv.justification,
              votedAt: mv.votedAt.toISOString(),
              councilor: mv.councilor,
            })),
          })),
        }))}
        propositions={data.propositions.map((p) => ({
          id: p.id,
          protocolNumber: p.protocolNumber,
          number: p.number,
          year: p.year,
          type: p.type,
          origin: p.origin,
          authorName: p.authorName,
          summary: p.summary,
          fullText: p.fullText,
          attachmentUrl: p.attachmentUrl,
          regime: p.regime,
          quorumType: p.quorumType,
          requiredTurns: p.requiredTurns,
          completedTurns: p.completedTurns,
          requiresCommitteeOpinion: p.requiresCommitteeOpinion,
          status: p.status,
          agendaLockBypassed: p.agendaLockBypassed,
          agendaLockBypassReason: p.agendaLockBypassReason,
          protocolledAt: p.protocolledAt.toISOString(),
          dispatchedAt: p.dispatchedAt ? p.dispatchedAt.toISOString() : null,
          approvedAt: p.approvedAt ? p.approvedAt.toISOString() : null,
          autographNumber: p.autographNumber,
          autographSentAt: p.autographSentAt ? p.autographSentAt.toISOString() : null,
          sanctionDeadlineAt: p.sanctionDeadlineAt
            ? p.sanctionDeadlineAt.toISOString()
            : null,
          sanctionedOrVetoedAt: p.sanctionedOrVetoedAt
            ? p.sanctionedOrVetoedAt.toISOString()
            : null,
          vetoReason: p.vetoReason,
          vetoJudgmentDeadlineAt: p.vetoJudgmentDeadlineAt
            ? p.vetoJudgmentDeadlineAt.toISOString()
            : null,
          lawNumber: p.lawNumber,
          publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
          movements: p.movements.map((m) => ({
            id: m.id,
            stage: m.stage,
            description: m.description,
            toStatus: m.toStatus,
            createdAt: m.createdAt.toISOString(),
          })),
          committeeReviews: p.committeeReviews.map((r) => ({
            id: r.id,
            status: r.status,
            opinionResult: r.opinionResult,
            deadlineAt: r.deadlineAt.toISOString(),
            committee: r.committee,
          })),
          amendments: p.amendments.map((am) => ({
            id: am.id,
            number: am.number,
            type: am.type,
            status: am.status,
            summary: am.summary,
            authorCouncilor: am.authorCouncilor,
          })),
        }))}
        amendments={data.amendments.map((am) => ({
          id: am.id,
          number: am.number,
          type: am.type,
          status: am.status,
          summary: am.summary,
          text: am.text,
          createdAt: am.createdAt.toISOString(),
          proposition: am.proposition,
          authorCouncilor: am.authorCouncilor,
        }))}
        sessions={data.sessions.map((s) => ({
          id: s.id,
          number: s.number,
          year: s.year,
          type: s.type,
          title: s.title,
          scheduledAt: s.scheduledAt.toISOString(),
          status: s.status,
          agendaDeliveredAt: s.agendaDeliveredAt ? s.agendaDeliveredAt.toISOString() : null,
          agendaItems: s.agendaItems.map((item) => ({
            id: item.id,
            orderIndex: item.orderIndex,
            turnNumber: item.turnNumber,
            discussionType: item.discussionType,
            quorumType: item.quorumType,
            votingStatus: item.votingStatus,
            result: item.result,
            proposition: item.proposition,
            amendment: item.amendment,
          })),
          minutes: s.minutes
            ? {
                id: s.minutes.id,
                status: s.minutes.status,
                minutesNumber: s.minutes.minutesNumber,
                year: s.minutes.year,
              }
            : null,
        }))}
        minutes={data.minutes.map((m) => ({
          id: m.id,
          minutesNumber: m.minutesNumber,
          year: m.year,
          autoGeneratedContent: m.autoGeneratedContent,
          editedContent: m.editedContent,
          pdfUrl: m.pdfUrl,
          status: m.status,
          publishedAt: m.publishedAt ? m.publishedAt.toISOString() : null,
          session: {
            id: m.session.id,
            number: m.session.number,
            year: m.session.year,
            type: m.session.type,
            title: m.session.title,
            scheduledAt: m.session.scheduledAt.toISOString(),
            status: m.session.status,
          },
        }))}
      />
    </div>
  );
}

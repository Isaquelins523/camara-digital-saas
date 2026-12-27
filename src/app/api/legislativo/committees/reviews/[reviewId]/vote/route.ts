import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CommitteeVoteChoice } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import { consolidateCommitteeOpinion } from "@/lib/legislative/regiment-helpers";

const committeeVoteSchema = z.object({
  vote: z.nativeEnum(CommitteeVoteChoice),
  justification: z
    .string()
    .trim()
    .min(5, "A justificativa do voto em comissão é obrigatória (mínimo 5 caracteres).")
    .max(3000),
  councilorId: z.string().min(1).optional(),
  opinionText: z.string().trim().max(6000).optional(),
  concludeNow: z.boolean().optional(),
  unconstitutionalFlag: z.boolean().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ reviewId: string }> }
) {
  const ctx = await requireApiChamberContext("legislative:committee_vote");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { reviewId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = committeeVoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para voto em comissão." },
      { status: 400 }
    );
  }

  const review = await prisma.committeeReview.findFirst({
    where: { id: reviewId, chamberId: ctx.chamberId },
    include: {
      committee: {
        include: {
          members: {
            where: { isActive: true },
            select: { councilorId: true, role: true },
          },
        },
      },
      proposition: true,
    },
  });

  if (!review) {
    return NextResponse.json(
      { error: "Parecer/distribuição de comissão não encontrado nesta Câmara." },
      { status: 404 }
    );
  }

  if (
    review.status === "DISPENSED_BY_PLENARY" ||
    review.proposition.status === "ARCHIVED_UNCONSTITUTIONAL"
  ) {
    return NextResponse.json(
      { error: "Este parecer foi dispensado ou a proposição já foi arquivada." },
      { status: 409 }
    );
  }

  const targetCouncilorId =
    ctx.session.role === "SUPER_ADMIN" && parsed.data.councilorId
      ? parsed.data.councilorId
      : ctx.session.councilorId;

  if (!targetCouncilorId) {
    return NextResponse.json(
      { error: "Usuário autenticado não possui perfil de vereador vinculado." },
      { status: 403 }
    );
  }

  const isMember = review.committee.members.some(
    (m) => m.councilorId === targetCouncilorId
  );
  if (!isMember) {
    return NextResponse.json(
      {
        error: `O vereador não é membro ativo da comissão ${review.committee.code}.`,
      },
      { status: 403 }
    );
  }

  const now = new Date();

  const voteRecord = await prisma.committeeMemberVote.upsert({
    where: {
      reviewId_councilorId: {
        reviewId: review.id,
        councilorId: targetCouncilorId,
      },
    },
    update: {
      vote: parsed.data.vote,
      justification: parsed.data.justification,
      votedAt: now,
    },
    create: {
      chamberId: ctx.chamberId,
      reviewId: review.id,
      councilorId: targetCouncilorId,
      vote: parsed.data.vote,
      justification: parsed.data.justification,
      votedAt: now,
    },
  });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "COMMITTEE_MEMBER_VOTED",
    entityType: "CommitteeMemberVote",
    entityId: voteRecord.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: {
      reviewId: review.id,
      committeeCode: review.committee.code,
      propositionId: review.propositionId,
      councilorId: targetCouncilorId,
    },
    payload: {
      vote: parsed.data.vote,
      justification: parsed.data.justification,
    },
  });

  const allVotes = await prisma.committeeMemberVote.findMany({
    where: { reviewId: review.id, chamberId: ctx.chamberId },
  });

  const consolidation = consolidateCommitteeOpinion({
    isMandatoryFirst: review.committee.isMandatoryFirst,
    activeMemberCount: review.committee.members.length,
    votes: allVotes,
    unconstitutionalFlag: parsed.data.unconstitutionalFlag,
  });

  const shouldConclude =
    consolidation.allActiveMembersVoted || Boolean(parsed.data.concludeNow);

  let updatedReview = await prisma.committeeReview.findUniqueOrThrow({
    where: { id: review.id },
  });
  let updatedProposition = review.proposition;
  let archivedUnconstitutional = false;

  if (shouldConclude) {
    const opinionText =
      parsed.data.opinionText?.trim() ||
      review.opinionText ||
      `Parecer consolidado da ${review.committee.code}: ${consolidation.opinionResult} (${allVotes.length}/${review.committee.members.length} votos).`;

    const txResult = await prisma.$transaction(async (tx) => {
      const rev = await tx.committeeReview.update({
        where: { id: review.id },
        data: {
          status: "CONCLUDED",
          opinionResult: consolidation.opinionResult,
          opinionText,
          concludedAt: now,
        },
      });

      let prop = review.proposition;

      // RI Art. 57 §1º: Parecer contrário unânime por inconstitucionalidade da CLJRF arquiva o projeto, EXCETO VETO
      if (
        consolidation.opinionResult === "UNCONSTITUTIONAL_UNANIMOUS" &&
        review.committee.isMandatoryFirst &&
        review.proposition.type !== "VETO"
      ) {
        archivedUnconstitutional = true;
        prop = await tx.proposition.update({
          where: { id: review.propositionId },
          data: { status: "ARCHIVED_UNCONSTITUTIONAL" },
        });
        await tx.propositionMovement.create({
          data: {
            chamberId: ctx.chamberId,
            propositionId: review.propositionId,
            fromStatus: review.proposition.status,
            toStatus: "ARCHIVED_UNCONSTITUTIONAL",
            stage: "Arquivamento por Inconstitucionalidade (RI Art. 57 §1º)",
            description: `Parecer contrário unânime da ${review.committee.code} pela inconstitucionalidade. Proposição arquivada automaticamente.`,
            actorUserId: ctx.session.userId,
          },
        });
      } else {
        const siblingReviews = await tx.committeeReview.findMany({
          where: { propositionId: review.propositionId, chamberId: ctx.chamberId },
          select: { status: true },
        });
        const allReviewsDone =
          siblingReviews.length > 0 &&
          siblingReviews.every(
            (r) => r.status === "CONCLUDED" || r.status === "DISPENSED_BY_PLENARY"
          );

        if (allReviewsDone && review.proposition.status === "IN_COMMITTEES") {
          prop = await tx.proposition.update({
            where: { id: review.propositionId },
            data: { status: "READY_FOR_AGENDA" },
          });
          await tx.propositionMovement.create({
            data: {
              chamberId: ctx.chamberId,
              propositionId: review.propositionId,
              fromStatus: review.proposition.status,
              toStatus: "READY_FOR_AGENDA",
              stage: "Pareceres Concluídos",
              description:
                "Todas as comissões concluíram os pareceres; proposição apta para a Ordem do Dia.",
              actorUserId: ctx.session.userId,
            },
          });
        }
      }

      await markPntpCriteriaUpdated({
        chamberId: ctx.chamberId,
        codes: ["20.3", "20.5"],
        updatedAt: now,
        tx,
      });

      return { rev, prop };
    });

    updatedReview = txResult.rev;
    updatedProposition = txResult.prop;

    if (archivedUnconstitutional) {
      await createAuditLog({
        chamberId: ctx.chamberId,
        userId: ctx.session.userId,
        userRole: ctx.session.role,
        action: "PROPOSITION_ARCHIVED_UNCONSTITUTIONAL",
        entityType: "Proposition",
        entityId: review.propositionId,
        ipAddress: extractClientIp(request.headers),
        userAgent: request.headers.get("user-agent"),
        context: { reviewId: review.id, committeeCode: review.committee.code },
      });
    }
  }

  return NextResponse.json({
    vote: voteRecord,
    review: updatedReview,
    proposition: updatedProposition,
    consolidation,
    archivedUnconstitutional,
  });
}

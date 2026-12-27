import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CommitteeMemberRole } from "@prisma/client";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { markPntpCriteriaUpdated } from "@/lib/pntp-sync";
import { prisma } from "@/lib/prisma";
import { canCouncilorJoinCommittee } from "@/lib/regiment";
import { extractClientIp } from "@/lib/tenant";
import { getChamberRegimentConfig } from "@/lib/legislative/regiment-helpers";

const memberMutationSchema = z.object({
  action: z.enum(["ADD", "REMOVE"]).default("ADD"),
  committeeId: z.string().min(1),
  councilorId: z.string().min(1),
  role: z.nativeEnum(CommitteeMemberRole).default("MEMBER"),
});

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("legislative:agenda_manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = memberMutationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para composição de comissão." },
      { status: 400 }
    );
  }

  const { action, committeeId, councilorId, role } = parsed.data;

  const [committee, councilor, config] = await Promise.all([
    prisma.committee.findFirst({
      where: { id: committeeId, chamberId: ctx.chamberId, isActive: true },
    }),
    prisma.councilorProfile.findFirst({
      where: { id: councilorId, chamberId: ctx.chamberId, isActive: true },
      include: {
        committeeMemberships: {
          where: { isActive: true },
          include: { committee: { select: { id: true, type: true } } },
        },
      },
    }),
    getChamberRegimentConfig(ctx.chamberId),
  ]);

  if (!committee) {
    return NextResponse.json({ error: "Comissão não encontrada nesta Câmara." }, { status: 404 });
  }
  if (!councilor) {
    return NextResponse.json({ error: "Vereador não encontrado nesta Câmara." }, { status: 404 });
  }

  if (action === "REMOVE") {
    const updated = await prisma.committeeMember.updateMany({
      where: {
        chamberId: ctx.chamberId,
        committeeId: committee.id,
        councilorId: councilor.id,
        isActive: true,
      },
      data: { isActive: false, endDate: new Date() },
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "COMMITTEE_MEMBER_REMOVED",
      entityType: "CommitteeMember",
      entityId: `${committee.id}:${councilor.id}`,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });

    await markPntpCriteriaUpdated({ chamberId: ctx.chamberId, codes: ["20.1", "20.5"] });

    return NextResponse.json({ removedCount: updated.count });
  }

  const existingInThisCommittee = councilor.committeeMemberships.find(
    (m) => m.committeeId === committee.id
  );

  const activePermanentCount = councilor.committeeMemberships.filter(
    (m) => m.committee.type === "PERMANENT" && m.committeeId !== committee.id
  ).length;

  const eligibility = canCouncilorJoinCommittee({
    config,
    boardRole: councilor.boardRole,
    committeeType: committee.type,
    activePermanentCommitteeCount: activePermanentCount,
  });

  if (!eligibility.allowed) {
    return NextResponse.json({ error: eligibility.reason }, { status: 409 });
  }

  const member = existingInThisCommittee
    ? await prisma.committeeMember.update({
        where: { id: existingInThisCommittee.id },
        data: { role, isActive: true, endDate: null },
        include: {
          councilor: { select: { id: true, parliamentaryName: true, party: true } },
        },
      })
    : await prisma.committeeMember.upsert({
        where: {
          committeeId_councilorId: {
            committeeId: committee.id,
            councilorId: councilor.id,
          },
        },
        update: { role, isActive: true, endDate: null },
        create: {
          chamberId: ctx.chamberId,
          committeeId: committee.id,
          councilorId: councilor.id,
          role,
          isActive: true,
        },
        include: {
          councilor: { select: { id: true, parliamentaryName: true, party: true } },
        },
      });

  await createAuditLog({
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    action: "COMMITTEE_MEMBER_ASSIGNED",
    entityType: "CommitteeMember",
    entityId: member.id,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
    context: { committeeCode: committee.code, councilorId: councilor.id, role },
  });

  await markPntpCriteriaUpdated({ chamberId: ctx.chamberId, codes: ["20.1", "20.5"] });

  return NextResponse.json({ member }, { status: 201 });
}

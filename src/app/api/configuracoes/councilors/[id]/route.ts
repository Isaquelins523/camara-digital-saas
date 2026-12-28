import { NextResponse, type NextRequest } from "next/server";
import { BoardRole, type Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import { deleteLocalUploadIfOwned, parseLocalUploadUrl } from "@/lib/uploads";

export const dynamic = "force-dynamic";

class CouncilorConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CouncilorConflictError";
  }
}

const optionalNullableString = (max: number) =>
  z.preprocess((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  }, z.string().max(max).nullable().optional());

const optionalNullableSafeUrl = z.preprocess((val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  }
  return val;
}, z.string().max(500).refine(isSafeUploadOrHttpUrl, "Informe uma URL de foto válida (/api/uploads/... ou http(s)://...).").nullable().optional());

const updateCouncilorSchema = z.object({
  parliamentaryName: z
    .string()
    .trim()
    .min(2, "Informe o nome parlamentar (mínimo 2 caracteres).")
    .max(150)
    .optional(),
  party: z
    .string()
    .trim()
    .min(2, "Informe a sigla do partido.")
    .max(30)
    .optional(),
  boardRole: z
    .nativeEnum(BoardRole, {
      errorMap: () => ({ message: "Cargo da Mesa Diretora inválido." }),
    })
    .optional(),
  isPartyLeader: z.boolean().optional(),
  legislature: z.string().trim().min(4).max(20).optional(),
  biography: optionalNullableString(4000),
  photoUrl: optionalNullableSafeUrl,
  isActive: z.boolean().optional(),
  votingPin: z.string().nullable().optional(),
});

function parseLegislatureDates(legislature: string): {
  mandateStart: Date;
  mandateEnd: Date;
} | null {
  const match = /^(\d{4})-(\d{4})$/.exec(legislature.trim());
  if (!match) return null;
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  if (
    !Number.isInteger(startYear) ||
    !Number.isInteger(endYear) ||
    startYear < 1900 ||
    endYear > 2200 ||
    endYear < startYear
  ) {
    return null;
  }
  return {
    mandateStart: new Date(Date.UTC(startYear, 0, 1, 0, 0, 0)),
    mandateEnd: new Date(Date.UTC(endYear, 11, 31, 23, 59, 59)),
  };
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiChamberContext("users:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const { id } = await context.params;
    const existing = await prisma.councilorProfile.findFirst({
      where: { id, chamberId: ctx.chamberId },
      include: {
        user: {
          select: {
            id: true,
            role: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Vereador não encontrado nesta Câmara." },
        { status: 404 }
      );
    }

    if (
      ctx.session.role !== "SUPER_ADMIN" &&
      existing.user.role === "SUPER_ADMIN"
    ) {
      return NextResponse.json(
        {
          error:
            "Administrador da Câmara não pode editar perfil vinculado a um Super Administrador.",
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = updateCouncilorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Dados do perfil parlamentar inválidos.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const updateData: Prisma.CouncilorProfileUpdateInput = {};

    if (data.parliamentaryName !== undefined) {
      updateData.parliamentaryName = data.parliamentaryName;
    }
    if (data.party !== undefined) updateData.party = data.party;
    if (data.boardRole !== undefined) updateData.boardRole = data.boardRole;
    if (data.isPartyLeader !== undefined) {
      updateData.isPartyLeader = data.isPartyLeader;
    }
    if (data.biography !== undefined) updateData.biography = data.biography;
    if (data.photoUrl !== undefined) updateData.photoUrl = data.photoUrl;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;

    if (data.legislature !== undefined) {
      const mandateDates = parseLegislatureDates(data.legislature);
      if (!mandateDates) {
        return NextResponse.json(
          {
            error:
              "Legislatura inválida. Informe no formato AAAA-AAAA (ex.: 2025-2028).",
          },
          { status: 400 }
        );
      }
      updateData.legislature = data.legislature;
      updateData.mandateStart = mandateDates.mandateStart;
      updateData.mandateEnd = mandateDates.mandateEnd;
    }

    const effectivePin =
      typeof data.votingPin === "string" && data.votingPin.length > 0
        ? data.votingPin
        : null;

    if (effectivePin !== null && !/^\d{4,8}$/.test(effectivePin)) {
      return NextResponse.json(
        {
          error:
            "O PIN de votação deve conter entre 4 e 8 dígitos numéricos.",
        },
        { status: 400 }
      );
    }

    const pinHash =
      effectivePin !== null ? await hashPassword(effectivePin) : null;

    const nextBoardRole = data.boardRole ?? existing.boardRole;
    const nextIsActive = data.isActive ?? existing.isActive;

    const ipAddress = extractClientIp(request.headers);
    const userAgent = request.headers.get("user-agent");

    const councilor = await prisma.$transaction(async (tx) => {
      if (nextBoardRole === "PRESIDENT" && nextIsActive === true) {
        await tx.$queryRaw`SELECT id FROM "Chamber" WHERE id = ${ctx.chamberId} FOR UPDATE`;

        const existingPresident = await tx.councilorProfile.findFirst({
          where: {
            chamberId: ctx.chamberId,
            id: { not: existing.id },
            boardRole: "PRESIDENT",
            isActive: true,
          },
          select: { id: true, parliamentaryName: true },
        });
        if (existingPresident) {
          throw new CouncilorConflictError(
            `Já existe um Presidente da Câmara ativo (${existingPresident.parliamentaryName}). Altere o cargo do presidente atual antes de nomear outro.`
          );
        }
      }

      const updated = await tx.councilorProfile.update({
        where: { id: existing.id, chamberId: ctx.chamberId },
        data: updateData,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              isActive: true,
            },
          },
        },
      });

      if (pinHash !== null) {
        await tx.user.update({
          where: { id: existing.userId, chamberId: ctx.chamberId },
          data: { pinHash },
        });
      }

      await tx.auditLog.create({
        data: {
          chamberId: ctx.chamberId,
          userId: ctx.session.userId,
          userRole: ctx.session.role,
          action: "COUNCILOR_UPDATED",
          entityType: "CouncilorProfile",
          entityId: updated.id,
          ipAddress,
          userAgent,
          payloadJson: {
            updatedFields: Object.keys(updateData),
            boardRole: updated.boardRole,
            isActive: updated.isActive,
            pinUpdated: Boolean(pinHash),
          },
        },
      });

      return updated;
    });

    if (
      data.photoUrl !== undefined &&
      existing.photoUrl &&
      existing.photoUrl !== councilor.photoUrl
    ) {
      const parsedOldPhoto = parseLocalUploadUrl(existing.photoUrl, ctx.chamberId);
      if (parsedOldPhoto?.category === "councilor-photo") {
        await deleteLocalUploadIfOwned(existing.photoUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    return NextResponse.json({ councilor }, { status: 200 });
  } catch (error) {
    if (error instanceof CouncilorConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("[api/configuracoes/councilors/[id] PATCH] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar perfil de vereador." },
      { status: 500 }
    );
  }
}

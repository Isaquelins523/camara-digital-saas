import { NextResponse, type NextRequest } from "next/server";
import { BoardRole, Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";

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

const createCouncilorSchema = z.object({
  userId: z.string().trim().min(1, "Selecione o usuário a ser vinculado."),
  parliamentaryName: z
    .string()
    .trim()
    .min(2, "Informe o nome parlamentar (mínimo 2 caracteres).")
    .max(150),
  party: z
    .string()
    .trim()
    .min(2, "Informe a sigla do partido.")
    .max(30),
  boardRole: z
    .nativeEnum(BoardRole, {
      errorMap: () => ({ message: "Cargo da Mesa Diretora inválido." }),
    })
    .default("NONE"),
  isPartyLeader: z.boolean().default(false),
  legislature: z.string().trim().min(4).max(20).default("2025-2028"),
  biography: optionalNullableString(4000),
  photoUrl: optionalNullableSafeUrl,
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

export async function GET() {
  try {
    const ctx = await requireApiChamberContext("users:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const councilors = await prisma.councilorProfile.findMany({
      where: { chamberId: ctx.chamberId },
      orderBy: [{ isActive: "desc" }, { parliamentaryName: "asc" }],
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

    return NextResponse.json({ councilors }, { status: 200 });
  } catch (error) {
    console.error("[api/configuracoes/councilors GET] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao listar os vereadores da Câmara." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireApiChamberContext("users:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = createCouncilorSchema.safeParse(body);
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

    const targetUser = await prisma.user.findFirst({
      where: { id: data.userId, chamberId: ctx.chamberId },
      select: {
        id: true,
        role: true,
        councilorProfile: { select: { id: true } },
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: "Usuário não encontrado nesta Câmara." },
        { status: 404 }
      );
    }

    if (ctx.session.role !== "SUPER_ADMIN" && targetUser.role === "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error:
            "Administrador da Câmara não pode vincular um Super Administrador.",
        },
        { status: 403 }
      );
    }

    if (targetUser.councilorProfile) {
      return NextResponse.json(
        { error: "Este usuário já possui um perfil de vereador vinculado." },
        { status: 409 }
      );
    }

    const pinHash =
      effectivePin !== null ? await hashPassword(effectivePin) : null;

    const ipAddress = extractClientIp(request.headers);
    const userAgent = request.headers.get("user-agent");

    const councilor = await prisma.$transaction(async (tx) => {
      if (data.boardRole === "PRESIDENT") {
        await tx.$queryRaw`SELECT id FROM "Chamber" WHERE id = ${ctx.chamberId} FOR UPDATE`;

        const existingPresident = await tx.councilorProfile.findFirst({
          where: {
            chamberId: ctx.chamberId,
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

      const created = await tx.councilorProfile.create({
        data: {
          chamberId: ctx.chamberId,
          userId: targetUser.id,
          parliamentaryName: data.parliamentaryName,
          party: data.party,
          boardRole: data.boardRole,
          isPartyLeader: data.isPartyLeader,
          legislature: data.legislature,
          biography: data.biography ?? null,
          photoUrl: data.photoUrl ?? null,
          mandateStart: mandateDates.mandateStart,
          mandateEnd: mandateDates.mandateEnd,
          isActive: true,
        },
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
          where: { id: targetUser.id, chamberId: ctx.chamberId },
          data: { pinHash },
        });
      }

      await tx.auditLog.create({
        data: {
          chamberId: ctx.chamberId,
          userId: ctx.session.userId,
          userRole: ctx.session.role,
          action: "COUNCILOR_CREATED",
          entityType: "CouncilorProfile",
          entityId: created.id,
          ipAddress,
          userAgent,
          payloadJson: {
            userId: targetUser.id,
            parliamentaryName: created.parliamentaryName,
            party: created.party,
            boardRole: created.boardRole,
            isPartyLeader: created.isPartyLeader,
            legislature: created.legislature,
            pinUpdated: Boolean(pinHash),
          },
        },
      });

      return created;
    });

    return NextResponse.json({ councilor }, { status: 201 });
  } catch (error) {
    if (error instanceof CouncilorConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Este usuário já possui um perfil de vereador vinculado." },
        { status: 409 }
      );
    }
    console.error("[api/configuracoes/councilors POST] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao cadastrar perfil de vereador." },
      { status: 500 }
    );
  }
}

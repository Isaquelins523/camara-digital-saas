import { NextResponse, type NextRequest } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";

export const dynamic = "force-dynamic";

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

const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome completo (mínimo 2 caracteres).")
    .max(150),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  password: z
    .string()
    .refine(
      (val) => val.length >= 8 && val.trim().length >= 8,
      "A senha deve ter no mínimo 8 caracteres."
    ),
  role: z.nativeEnum(UserRole, {
    errorMap: () => ({ message: "Perfil de acesso inválido." }),
  }),
  cpfMasked: optionalNullableString(20),
  phone: optionalNullableString(40),
});

const USER_PUBLIC_SELECT = {
  id: true,
  chamberId: true,
  name: true,
  email: true,
  role: true,
  cpfMasked: true,
  phone: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  councilorProfile: {
    select: {
      id: true,
      parliamentaryName: true,
      party: true,
      boardRole: true,
      isActive: true,
    },
  },
} as const;

export async function GET() {
  try {
    const ctx = await requireApiChamberContext("users:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const users = await prisma.user.findMany({
      where: { chamberId: ctx.chamberId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: USER_PUBLIC_SELECT,
    });

    return NextResponse.json({ users }, { status: 200 });
  } catch (error) {
    console.error("[api/configuracoes/users GET] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao listar os usuários da Câmara." },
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

    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados do usuário inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    if (ctx.session.role !== "SUPER_ADMIN" && data.role === "SUPER_ADMIN") {
      return NextResponse.json(
        {
          error:
            "Administrador da Câmara não pode criar usuário Super Administrador.",
        },
        { status: 403 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: {
        chamberId_email: {
          chamberId: ctx.chamberId,
          email: data.email,
        },
      },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Já existe um usuário cadastrado com este e-mail nesta Câmara." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(data.password);

    const created = await prisma.user.create({
      data: {
        chamberId: ctx.chamberId,
        name: data.name,
        email: data.email,
        passwordHash,
        role: data.role,
        cpfMasked: data.cpfMasked ?? null,
        phone: data.phone ?? null,
        isActive: true,
      },
      select: USER_PUBLIC_SELECT,
    });

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        name: created.name,
        email: created.email,
        role: created.role,
      },
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Já existe um usuário cadastrado com este e-mail nesta Câmara." },
        { status: 409 }
      );
    }
    console.error("[api/configuracoes/users POST] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao criar usuário da Câmara." },
      { status: 500 }
    );
  }
}

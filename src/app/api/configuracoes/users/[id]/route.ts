import { NextResponse, type NextRequest } from "next/server";
import { type Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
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

const updateUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome completo (mínimo 2 caracteres).")
    .max(150)
    .optional(),
  role: z
    .nativeEnum(UserRole, {
      errorMap: () => ({ message: "Perfil de acesso inválido." }),
    })
    .optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().nullable().optional(),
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
    const targetUser = await prisma.user.findFirst({
      where: { id, chamberId: ctx.chamberId },
      select: {
        id: true,
        chamberId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: "Usuário não encontrado nesta Câmara." },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados do usuário inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;

    if (
      id === ctx.session.userId &&
      (data.isActive === false ||
        (data.role !== undefined && data.role !== ctx.session.role))
    ) {
      return NextResponse.json(
        {
          error:
            "Você não pode desativar sua própria conta nem alterar seu próprio perfil de acesso.",
        },
        { status: 400 }
      );
    }

    if (ctx.session.role !== "SUPER_ADMIN") {
      if (targetUser.role === "SUPER_ADMIN") {
        return NextResponse.json(
          {
            error:
              "Administrador da Câmara não pode editar um Super Administrador.",
          },
          { status: 403 }
        );
      }

      if (data.role === "SUPER_ADMIN") {
        return NextResponse.json(
          {
            error:
              "Administrador da Câmara não pode promover usuário para Super Administrador.",
          },
          { status: 403 }
        );
      }
    }

    const effectiveNewPassword =
      typeof data.newPassword === "string" && data.newPassword.length > 0
        ? data.newPassword
        : null;

    if (effectiveNewPassword !== null && effectiveNewPassword.trim().length < 8) {
      return NextResponse.json(
        { error: "A nova senha deve ter no mínimo 8 caracteres." },
        { status: 400 }
      );
    }

    const updateData: Prisma.UserUpdateInput = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.role !== undefined) updateData.role = data.role;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.cpfMasked !== undefined) updateData.cpfMasked = data.cpfMasked;
    if (data.phone !== undefined) updateData.phone = data.phone;

    if (effectiveNewPassword !== null) {
      updateData.passwordHash = await hashPassword(effectiveNewPassword);
    }

    const shouldRevokeSessions =
      data.isActive === false || effectiveNewPassword !== null;

    const ipAddress = extractClientIp(request.headers);
    const userAgent = request.headers.get("user-agent");

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUser.id, chamberId: ctx.chamberId },
        data: updateData,
        select: USER_PUBLIC_SELECT,
      });

      let revokedSessionsCount = 0;
      if (shouldRevokeSessions) {
        const revoked = await tx.userSession.updateMany({
          where: {
            userId: targetUser.id,
            chamberId: ctx.chamberId,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
        revokedSessionsCount = revoked.count;
      }

      await tx.auditLog.create({
        data: {
          chamberId: ctx.chamberId,
          userId: ctx.session.userId,
          userRole: ctx.session.role,
          action: "USER_UPDATED",
          entityType: "User",
          entityId: targetUser.id,
          ipAddress,
          userAgent,
          payloadJson: {
            updatedFields: Object.keys(updateData).filter(
              (field) => field !== "passwordHash"
            ),
            role: user.role,
            isActive: user.isActive,
            passwordReset: Boolean(effectiveNewPassword),
            revokedSessionsCount,
          },
        },
      });

      return { user, revokedSessionsCount };
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("[api/configuracoes/users/[id] PATCH] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar usuário da Câmara." },
      { status: 500 }
    );
  }
}

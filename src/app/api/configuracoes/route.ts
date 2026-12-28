import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireApiChamberContext("chamber:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const [chamber, regimentConfig, users, councilors] = await Promise.all([
      prisma.chamber.findUnique({
        where: { id: ctx.chamberId },
      }),
      prisma.chamberRegimentConfig.findUnique({
        where: { chamberId: ctx.chamberId },
      }),
      prisma.user.findMany({
        where: { chamberId: ctx.chamberId },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        select: {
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
        },
      }),
      prisma.councilorProfile.findMany({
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
      }),
    ]);

    if (!chamber) {
      return NextResponse.json(
        { error: "Câmara não encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        chamber,
        regimentConfig,
        users,
        councilors,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[api/configuracoes GET] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao carregar configurações da Câmara." },
      { status: 500 }
    );
  }
}

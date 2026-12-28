import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { extractClientIp } from "@/lib/tenant";
import {
  AdminChamberServiceError,
  provisionNewChamber,
  type ProvisionChamberInput,
} from "@/lib/admin/chambers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { error: "Autenticação obrigatória." },
        { status: 401 }
      );
    }

    if (session.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao Super Administrador da plataforma." },
        { status: 403 }
      );
    }

    const rows = await prisma.chamber.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        slug: true,
        customDomain: true,
        name: true,
        officialName: true,
        cnpj: true,
        municipality: true,
        state: true,
        isActive: true,
        primaryColor: true,
        secondaryColor: true,
        accentColor: true,
        createdAt: true,
        _count: {
          select: {
            users: true,
            councilorProfiles: true,
            propositions: true,
          },
        },
      },
    });

    const chambers = rows.map((chamber) => ({
      id: chamber.id,
      slug: chamber.slug,
      customDomain: chamber.customDomain,
      name: chamber.name,
      officialName: chamber.officialName,
      cnpj: chamber.cnpj,
      municipality: chamber.municipality,
      state: chamber.state,
      isActive: chamber.isActive,
      primaryColor: chamber.primaryColor,
      secondaryColor: chamber.secondaryColor,
      accentColor: chamber.accentColor,
      createdAt: chamber.createdAt,
      _count: {
        users: chamber._count.users,
        councilors: chamber._count.councilorProfiles,
        propositions: chamber._count.propositions,
      },
    }));

    return NextResponse.json({ chambers }, { status: 200 });
  } catch (error) {
    console.error("[api/admin/chambers GET] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao listar as Câmaras cadastradas." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { error: "Autenticação obrigatória." },
        { status: 401 }
      );
    }

    if (session.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao Super Administrador da plataforma." },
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

    const result = await provisionNewChamber(
      body as ProvisionChamberInput,
      session.userId,
      {
        ipAddress: extractClientIp(request.headers),
        userAgent: request.headers.get("user-agent"),
        actorRole: session.role,
      }
    );

    return NextResponse.json(
      {
        chamber: result.chamber,
        adminUser: result.adminUser,
        createdCommitteesCount: result.createdCommitteesCount,
        createdCriteriaCount: result.createdCriteriaCount,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof AdminChamberServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[api/admin/chambers POST] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao provisionar nova Câmara Municipal." },
      { status: 500 }
    );
  }
}

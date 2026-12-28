import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { extractClientIp } from "@/lib/tenant";
import {
  AdminChamberServiceError,
  updateChamberAdmin,
  type UpdateChamberAdminInput,
} from "@/lib/admin/chambers";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const result = await updateChamberAdmin(
      id,
      body as UpdateChamberAdminInput,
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
        revokedSessionsCount: result.revokedSessionsCount,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof AdminChamberServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[api/admin/chambers/[id] PATCH] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar dados da Câmara Municipal." },
      { status: 500 }
    );
  }
}

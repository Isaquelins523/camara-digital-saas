import { NextResponse } from "next/server";
import { getSession, type SessionPayload } from "./auth";
import { assertChamberId } from "./prisma";
import { hasPermission, type Permission } from "./rbac";
import { getCurrentChamber, type ChamberWithConfig } from "./tenant";

export interface ApiChamberContextSuccess {
  chamber: ChamberWithConfig;
  chamberId: string;
  session: SessionPayload;
}

export interface ApiChamberContextError {
  errorResponse: NextResponse;
}

export type ApiChamberContextResult = ApiChamberContextSuccess | ApiChamberContextError;

/**
 * Resolve e valida o contexto multi-câmara + autenticação + RBAC para rotas de API protegidas.
 * REGRA FAIL-CLOSED: quando o host/slug atual não corresponde a nenhuma Câmara ativa,
 * retorna 404 mesmo para SUPER_ADMIN.
 */
export async function requireApiChamberContext(
  requiredPermission?: Permission
): Promise<ApiChamberContextResult> {
  const currentChamber = await getCurrentChamber();
  if (!currentChamber) {
    return {
      errorResponse: NextResponse.json(
        { error: "Câmara não encontrada" },
        { status: 404 }
      ),
    };
  }

  const session = await getSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: "Autenticação obrigatória." },
        { status: 401 }
      ),
    };
  }

  if (session.role !== "SUPER_ADMIN" && session.chamberId !== currentChamber.id) {
    return {
      errorResponse: NextResponse.json(
        { error: "Sessão pertence a outra Câmara Municipal." },
        { status: 403 }
      ),
    };
  }

  if (requiredPermission && !hasPermission(session.role, requiredPermission)) {
    return {
      errorResponse: NextResponse.json(
        { error: "Permissão insuficiente para esta operação." },
        { status: 403 }
      ),
    };
  }

  return {
    chamber: currentChamber,
    chamberId: assertChamberId(currentChamber.id),
    session,
  };
}

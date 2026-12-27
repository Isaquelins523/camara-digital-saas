import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { extractClientIp } from "@/lib/tenant";
import type { ApiChamberContextSuccess } from "@/lib/api-auth";
import { PlenaryActionError, type ActorContext } from "./service";

export function buildActorContext(
  ctx: ApiChamberContextSuccess,
  request: Request
): ActorContext {
  return {
    chamberId: ctx.chamberId,
    userId: ctx.session.userId,
    userRole: ctx.session.role,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  };
}

export function handlePlenaryRouteError(error: unknown): NextResponse {
  if (error instanceof PlenaryActionError) {
    return NextResponse.json(
      {
        error: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.status }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Dados de entrada inválidos.",
        issues: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  console.error("[plenario-api] erro inesperado:", error);
  return NextResponse.json(
    { error: "Erro interno ao processar operação do Plenário." },
    { status: 500 }
  );
}

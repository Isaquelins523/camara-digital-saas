import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { extractClientIp } from "@/lib/tenant";
import {
  declareNonOccurrence,
  NonOccurrenceValidationError,
} from "@/lib/pntp/non-occurrence";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ctx = await requireApiChamberContext("transparency:declare_non_occurrence");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  try {
    const declaration = await declareNonOccurrence({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      input: body as never,
    });

    return NextResponse.json({ declaration }, { status: 201 });
  } catch (err) {
    if (err instanceof NonOccurrenceValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    if (err instanceof ZodError) {
      return NextResponse.json(
        { error: err.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 }
      );
    }
    throw err;
  }
}

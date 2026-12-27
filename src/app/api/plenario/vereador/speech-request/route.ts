import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { cancelOwnSpeechRequest, requestSpeechFloor } from "@/lib/plenary/service";

const speechRequestSchema = z.object({
  sessionId: z.string().min(1),
  speechType: z.string().min(1).max(120).optional(),
});

const cancelSpeechRequestSchema = z.object({
  sessionId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:checkin");
    if ("errorResponse" in auth) return auth.errorResponse;

    if (!auth.session.councilorId) {
      return NextResponse.json(
        { error: "Usuário não possui perfil de Vereador vinculado nesta Câmara." },
        { status: 403 }
      );
    }

    const body = speechRequestSchema.parse(await request.json());
    const entry = await requestSpeechFloor({
      actor: buildActorContext(auth, request),
      councilorId: auth.session.councilorId,
      sessionId: body.sessionId,
      speechType: body.speechType,
    });

    return NextResponse.json({ ok: true, entry }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:checkin");
    if ("errorResponse" in auth) return auth.errorResponse;

    if (!auth.session.councilorId) {
      return NextResponse.json(
        { error: "Usuário não possui perfil de Vereador vinculado nesta Câmara." },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const querySessionId = url.searchParams.get("sessionId");
    const parsedBody = querySessionId
      ? { sessionId: querySessionId }
      : cancelSpeechRequestSchema.parse(await request.json());

    const entry = await cancelOwnSpeechRequest({
      actor: buildActorContext(auth, request),
      councilorId: auth.session.councilorId,
      sessionId: parsedBody.sessionId,
    });

    return NextResponse.json({ ok: true, entry }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { submitCouncilorCheckin } from "@/lib/plenary/service";

const checkinSchema = z.object({
  sessionId: z.string().min(1),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  qrToken: z.string().min(1),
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

    const body = checkinSchema.parse(await request.json());
    const result = await submitCouncilorCheckin({
      actor: buildActorContext(auth, request),
      councilorId: auth.session.councilorId,
      sessionId: body.sessionId,
      latitude: body.latitude,
      longitude: body.longitude,
      qrToken: body.qrToken,
    });

    return NextResponse.json(
      {
        ok: true,
        attendance: result.attendance,
        distanceMeters: result.distanceMeters,
        usedGraceWindow: result.usedGraceWindow,
      },
      { status: 200 }
    );
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

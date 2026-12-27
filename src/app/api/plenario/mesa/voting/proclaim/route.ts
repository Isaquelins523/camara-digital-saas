import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { proclaimAgendaResult } from "@/lib/plenary/service";

const proclaimSchema = z.object({
  agendaItemId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:manage_session");
    if ("errorResponse" in auth) return auth.errorResponse;

    const body = proclaimSchema.parse(await request.json());
    const result = await proclaimAgendaResult({
      actor: buildActorContext(auth, request),
      agendaItemId: body.agendaItemId,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

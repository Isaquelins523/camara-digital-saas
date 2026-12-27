import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { closeAgendaVoting } from "@/lib/plenary/service";

const closeVotingSchema = z.object({
  agendaItemId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:manage_session");
    if ("errorResponse" in auth) return auth.errorResponse;

    const body = closeVotingSchema.parse(await request.json());
    const result = await closeAgendaVoting({
      actor: buildActorContext(auth, request),
      agendaItemId: body.agendaItemId,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

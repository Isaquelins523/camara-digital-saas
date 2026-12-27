import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { castCouncilorVote } from "@/lib/plenary/service";

const voteSchema = z.object({
  agendaItemId: z.string().min(1),
  vote: z.enum(["YES", "NO", "ABSTAIN"]),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:vote");
    if ("errorResponse" in auth) return auth.errorResponse;

    if (!auth.session.councilorId) {
      return NextResponse.json(
        { error: "Usuário não possui perfil de Vereador vinculado nesta Câmara." },
        { status: 403 }
      );
    }

    const body = voteSchema.parse(await request.json());
    const result = await castCouncilorVote({
      actor: buildActorContext(auth, request),
      councilorId: auth.session.councilorId,
      agendaItemId: body.agendaItemId,
      vote: body.vote,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

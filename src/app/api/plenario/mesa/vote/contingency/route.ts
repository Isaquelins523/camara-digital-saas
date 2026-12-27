import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { recordBoardContingencyVote } from "@/lib/plenary/service";

const contingencyVoteSchema = z.object({
  agendaItemId: z.string().min(1),
  councilorId: z.string().min(1),
  vote: z.enum(["YES", "NO", "ABSTAIN", "IMPEDED"]),
  justification: z.string().min(5, "Justificativa obrigatória (mínimo 5 caracteres)."),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:contingency_vote");
    if ("errorResponse" in auth) return auth.errorResponse;

    const body = contingencyVoteSchema.parse(await request.json());
    const result = await recordBoardContingencyVote({
      actor: buildActorContext(auth, request),
      ...body,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

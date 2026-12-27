import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { hasPermission } from "@/lib/rbac";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { castPresidentTiebreakVote } from "@/lib/plenary/service";

const tiebreakSchema = z.object({
  agendaItemId: z.string().min(1),
  vote: z.enum(["YES", "NO"]),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:manage_session");
    if ("errorResponse" in auth) return auth.errorResponse;

    if (
      auth.session.role !== "PRESIDENT" &&
      auth.session.role !== "SUPER_ADMIN" &&
      !hasPermission(auth.session.role, "plenary:contingency_vote")
    ) {
      return NextResponse.json(
        { error: "Apenas o Presidente ou Mesa autorizada pode registrar o Voto de Minerva." },
        { status: 403 }
      );
    }

    const body = tiebreakSchema.parse(await request.json());
    const result = await castPresidentTiebreakVote({
      actor: buildActorContext(auth, request),
      agendaItemId: body.agendaItemId,
      vote: body.vote,
      castVia: auth.session.role === "PRESIDENT" ? "PWA" : "BOARD_CONTINGENCY",
    });

    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

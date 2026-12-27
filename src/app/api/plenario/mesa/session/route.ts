import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { manageSessionLifecycle } from "@/lib/plenary/service";

const sessionActionSchema = z.object({
  sessionId: z.string().min(1),
  action: z.enum(["open", "set_phase", "toggle_attendance", "set_tv_mode", "close"]),
  phase: z
    .enum([
      "PEQUENO_EXPEDIENTE",
      "GRANDE_EXPEDIENTE",
      "ORDEM_DO_DIA",
      "CONSIDERACOES_FINAIS",
    ])
    .optional(),
  attendanceOpen: z.boolean().optional(),
  tvMode: z.enum(["IDLE", "QUORUM", "DISCUSSION", "VOTING", "RESULT"]).optional(),
  activeAgendaItemId: z.string().min(1).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:manage_session");
    if ("errorResponse" in auth) return auth.errorResponse;

    const body = sessionActionSchema.parse(await request.json());
    const session = await manageSessionLifecycle({
      actor: buildActorContext(auth, request),
      ...body,
    });

    return NextResponse.json({ ok: true, session }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

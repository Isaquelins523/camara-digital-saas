import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { recordBoardContingencyAttendance } from "@/lib/plenary/service";

const contingencyAttendanceSchema = z.object({
  sessionId: z.string().min(1),
  councilorId: z.string().min(1),
  status: z.enum(["PRESENT", "ABSENT", "JUSTIFIED_ABSENCE", "IMPEDED"]),
  justification: z.string().min(5, "Justificativa obrigatória (mínimo 5 caracteres)."),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:contingency_vote");
    if ("errorResponse" in auth) return auth.errorResponse;

    const body = contingencyAttendanceSchema.parse(await request.json());
    const attendance = await recordBoardContingencyAttendance({
      actor: buildActorContext(auth, request),
      ...body,
    });

    return NextResponse.json({ ok: true, attendance }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

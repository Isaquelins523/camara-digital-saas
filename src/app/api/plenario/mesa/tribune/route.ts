import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildActorContext, handlePlenaryRouteError } from "@/lib/plenary/api-helpers";
import { manageTribuneTimer } from "@/lib/plenary/service";

const tribuneSchema = z.object({
  sessionId: z.string().min(1),
  action: z.enum([
    "start",
    "pause",
    "resume",
    "extend",
    "stop",
    "queue_add",
    "queue_remove",
    "queue_call_next",
  ]),
  speakerId: z.string().min(1).optional(),
  speechType: z.string().min(1).max(120).optional(),
  customMinutes: z.number().finite().min(1).max(60).optional(),
  extraSeconds: z.number().finite().int().min(10).max(1800).optional(),
  queueEntryId: z.string().min(1).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiChamberContext("plenary:manage_session");
    if ("errorResponse" in auth) return auth.errorResponse;

    const body = tribuneSchema.parse(await request.json());
    const session = await manageTribuneTimer({
      actor: buildActorContext(auth, request),
      ...body,
    });

    return NextResponse.json({ ok: true, session }, { status: 200 });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

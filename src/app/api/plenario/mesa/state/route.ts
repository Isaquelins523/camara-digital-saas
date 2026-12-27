import { NextResponse, type NextRequest } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { buildMesaSnapshot } from "@/lib/plenary/snapshot";
import { handlePlenaryRouteError } from "@/lib/plenary/api-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireApiChamberContext("plenary:manage_session");
    if ("errorResponse" in auth) return auth.errorResponse;

    const sessionId = request.nextUrl.searchParams.get("sessionId");
    const snapshot = await buildMesaSnapshot(auth.chamberId, sessionId);
    if (!snapshot) {
      return NextResponse.json({ error: "Câmara não encontrada" }, { status: 404 });
    }

    return NextResponse.json(snapshot, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handlePlenaryRouteError(error);
  }
}

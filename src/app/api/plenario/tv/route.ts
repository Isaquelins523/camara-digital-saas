import { NextResponse, type NextRequest } from "next/server";
import { getCurrentChamber } from "@/lib/tenant";
import { buildPublicTvSnapshot } from "@/lib/plenary/snapshot";

export const dynamic = "force-dynamic";

/**
 * GET /api/plenario/tv
 * Endpoint público estritamente somente leitura para o Painel Eletrônico na TV (/painel-tv).
 * Fail-closed: retorna 404 caso o tenant/Câmara não exista ou esteja inativo.
 */
export async function GET(request: NextRequest) {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json({ error: "Câmara não encontrada" }, { status: 404 });
  }

  const sessionId = request.nextUrl.searchParams.get("sessionId");
  const snapshot = await buildPublicTvSnapshot(chamber.id, {
    sessionId,
    rotateQr: true,
  });

  if (!snapshot) {
    return NextResponse.json({ error: "Câmara não encontrada" }, { status: 404 });
  }

  return NextResponse.json(snapshot, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

import { NextRequest, NextResponse } from "next/server";
import { getCurrentChamber } from "@/lib/tenant";
import {
  searchTransparencyPortal,
  type SearchResultCategory,
} from "@/lib/pntp/search";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const chamber = await getCurrentChamber();
  if (!chamber) {
    return NextResponse.json(
      { error: "Câmara Municipal não encontrada ou inativa." },
      { status: 404 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const query = (sp.get("q") ?? "").trim();
  const yearRaw = Number(sp.get("year"));
  const year =
    Number.isInteger(yearRaw) && yearRaw >= 2000 && yearRaw <= 2100 ? yearRaw : null;
  const categoryRaw = (sp.get("category") ?? "").trim() as SearchResultCategory | "";

  const result = await searchTransparencyPortal({
    chamberId: chamber.id,
    query,
    year,
    category: categoryRaw || null,
  });

  return NextResponse.json({
    chamberId: chamber.id,
    chamberName: chamber.name,
    ...result,
  });
}

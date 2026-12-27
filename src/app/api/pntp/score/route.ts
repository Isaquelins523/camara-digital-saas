import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { calculatePntpDiamondScore } from "@/lib/pntp/score";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireApiChamberContext("pntp:alerts_view");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const scorecard = await calculatePntpDiamondScore(ctx.chamberId);
  return NextResponse.json(scorecard);
}

import { NextResponse } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { getChamberContractsWithFuelBalance } from "@/lib/internal/fleet";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireApiChamberContext("fleet:manage");
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const contracts = await getChamberContractsWithFuelBalance(ctx.chamberId);
  return NextResponse.json({ contracts });
}

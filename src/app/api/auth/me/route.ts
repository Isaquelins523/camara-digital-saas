import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ROLE_PERMISSIONS, getRoleLabel } from "@/lib/rbac";
import { getCurrentChamber } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  const currentChamber = await getCurrentChamber();
  if (
    session.role !== "SUPER_ADMIN" &&
    (!currentChamber || session.chamberId !== currentChamber.id)
  ) {
    return NextResponse.json(
      {
        authenticated: false,
        error: currentChamber
          ? "Sessão pertence a outra Câmara Municipal."
          : "Câmara Municipal não encontrada ou inativa.",
        user: null,
      },
      { status: 403 }
    );
  }

  const chamber = await prisma.chamber.findFirst({
    where: { id: session.chamberId, isActive: true },
    select: {
      id: true,
      slug: true,
      name: true,
      municipality: true,
      state: true,
    },
  });

  if (!chamber) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    user: {
      ...session,
      roleLabel: getRoleLabel(session.role),
      permissions: ROLE_PERMISSIONS[session.role],
    },
    chamber,
  });
}

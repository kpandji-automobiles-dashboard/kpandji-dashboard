import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getActiveRoleUser } from "@/lib/require-active-role";

export async function PUT() {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }
  // Un changement direct de statut contournerait les contrôles du lancement.
  return NextResponse.json({ error: "Changement de statut indisponible jusqu'au lancement sécurisé" }, { status: 409 });
}

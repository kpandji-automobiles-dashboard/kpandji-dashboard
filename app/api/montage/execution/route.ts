import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getActiveRoleUser } from "@/lib/require-active-role";

export async function POST() {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }
  // Le lancement sécurisé et la consommation des réservations relèvent de l'US-CU-05.
  return NextResponse.json({ error: "Lancement indisponible avant la validation des réservations et remises" }, { status: 409 });
}

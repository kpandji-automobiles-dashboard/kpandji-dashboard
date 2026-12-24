import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getActiveRoleUser } from "@/lib/require-active-role";

export async function PATCH() {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE]))) {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }
  // Les transitions doivent passer par le futur workflow sécurisé de l'US-CU-05.
  return NextResponse.json({ error: "Changement d'étape indisponible" }, { status: 409 });
}
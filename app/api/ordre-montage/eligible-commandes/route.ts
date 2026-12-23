import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    if (!(await getActiveRoleUser([UserRole.MANAGER]))) {
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    }
    const commandes = await prisma.commande.findMany({
      where: { etapeCommande: { in: ["VERIFIER", "MONTAGE"] }, voitureModelId: { not: null } },
      select: {
        id: true, etapeCommande: true, voitureModelId: true,
        VoitureModel: { select: { model: true } },
        Client: { select: { nom: true } },
        Client_entreprise: { select: { nom_entreprise: true } },
        Voiture: {
          where: { OrdreMontage: { none: {} } },
          select: { id: true, voitureModelId: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    return NextResponse.json(commandes
      .filter(item => item.Voiture.some(voiture => voiture.voitureModelId === item.voitureModelId))
      .map(item => ({
        id: item.id, etapeCommande: item.etapeCommande,
        voitureModel: item.VoitureModel,
        client: item.Client, clientEntreprise: item.Client_entreprise,
        availableVehicles: item.Voiture.filter(voiture => voiture.voitureModelId === item.voitureModelId).length,
      })));
  } catch (error) {
    console.error("Chargement des commandes éligibles:", error);
    return NextResponse.json({ error: "Commandes indisponibles" }, { status: 500 });
  }
}

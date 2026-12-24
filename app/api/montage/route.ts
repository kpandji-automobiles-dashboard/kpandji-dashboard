import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";

const legacySchema = z.object({ ordreMontageId: z.string().trim().min(1) }).strict();

export async function GET() {
  try {
    if (!(await getActiveRoleUser([UserRole.CHEFUSINE, UserRole.MANAGER]))) {
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    }
    const montages = await prisma.montage.findMany({
      select: {
        etapeMontage: true, no_chassis: true, ordreMontageId: true,
        Commande_Montage_commandeIdToCommande: { select: {
          date_livraison: true, couleur: true, motorisation: true, transmission: true,
          VoitureModel: { select: { model: true } },
          Client: { select: { nom: true } }, Client_entreprise: { select: { nom_entreprise: true } },
        } },
      },
      orderBy: { etapeMontage: "asc" },
    });
    return NextResponse.json(montages);
  } catch (error) {
    console.error("Error fetching montages:", error);
    return NextResponse.json({ error: "Erreur lors de la récupération des montages" }, { status: 500 });
  }
}

// Compatibilité des ordres historiques CREER uniquement. Les nouvelles transmissions
// créent déjà leur montage dans /api/ordre-montage.
export async function POST(request: NextRequest) {
  try {
    const actor = await getActiveRoleUser([UserRole.MANAGER]);
    if (!actor) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    const parsed = legacySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Ordre requis" }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.ordreMontage.findUnique({
        where: { id: parsed.data.ordreMontageId },
        select: { id: true, commandeId: true, voitureId: true, ordreMontageFlag: true,
          Montage: { select: { id: true }, take: 1 },
          NumeroChassis: { select: { chassisNumber: true, chassisFlag: true, currentOrdreMontageId: true } },
          Voiture: { select: { voitureModelId: true } },
          Commande: { select: { etapeCommande: true, voitureModelId: true } },
        },
      });
      if (!order) return { status: 404, error: "Ordre introuvable" };
      if (order.ordreMontageFlag !== "CREER" || order.Montage.length) {
        return { status: 409, error: "Montage déjà créé ou ordre non historique" };
      }
      // Certains montages historiques ne renseignent que no_chassis.
      if (await tx.montage.findFirst({
        where: { OR: [{ ordreMontageId: order.id }, { no_chassis: order.id }] },
        select: { id: true },
      })) {
        return { status: 409, error: "Montage déjà créé pour cet ordre" };
      }
      if (!order.NumeroChassis.chassisNumber.trim() || order.NumeroChassis.chassisFlag !== "OCCUPE" ||
          order.NumeroChassis.currentOrdreMontageId !== order.id ||
          !order.Voiture.voitureModelId || order.Voiture.voitureModelId !== order.Commande.voitureModelId ||
          (order.Commande.etapeCommande !== "VERIFIER" && order.Commande.etapeCommande !== "MONTAGE")) {
        return { status: 409, error: "Ancien ordre incohérent ou non prêt" };
      }
      const now = new Date();
      const claim = await tx.ordreMontage.updateMany({
        where: { id: order.id, ordreMontageFlag: "CREER" },
        data: { ordreMontageFlag: "VALIDE", transmittedById: actor.id,
          transmittedAt: now, updatedAt: now },
      });
      if (claim.count !== 1) return { status: 409, error: "Ordre modifié entre temps" };
      const montage = await tx.montage.create({ data: {
        commandeId: order.commandeId, ordreMontageId: order.id, no_chassis: order.id,
        etapeMontage: "VALIDE",
      } });
      await tx.voiture.update({ where: { id: order.voitureId }, data: { etatVoiture: "MONTAGE", updatedAt: now } });
      await tx.commande.update({ where: { id: order.commandeId }, data: { etapeCommande: "MONTAGE", updatedAt: now } });
      return { status: 201, success: true, data: montage };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result, { status: result.status });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2034")) {
      return NextResponse.json({ error: "Montage concurrent" }, { status: 409 });
    }
    console.error("Error creating legacy montage:", error);
    return NextResponse.json({ error: "Montage impossible" }, { status: 500 });
  }
}

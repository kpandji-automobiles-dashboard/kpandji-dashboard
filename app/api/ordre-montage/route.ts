import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { transmitOrdresMontageSchema } from "@/lib/ordre-montage-validation";

class TransmissionError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function GET(request: NextRequest) {
  try {
    const actor = await getActiveRoleUser([UserRole.CHEFUSINE, UserRole.MANAGER]);
    if (!actor) {
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    }
    const activeScope = new URL(request.url).searchParams.get("scope") === "active";
    if (activeScope && actor.role !== UserRole.CHEFUSINE)
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    const orders = await prisma.ordreMontage.findMany({
      where: { ordreMontageFlag: activeScope ? { in: ["CREER", "VALIDE", "EXECUTION", "VERIFICATION", "CORRECTION"] } : "VALIDE" },
      include: {
        NumeroChassis: true,
        Commande: { select: {
          id: true,
          VoitureModel: { select: { model: true } },
          Client: { select: { nom: true } },
          Client_entreprise: { select: { nom_entreprise: true } },
        } },
        Voiture: { select: { id: true, VoitureModel: { select: { model: true } } } },
        partListVersion: { select: { id: true, version: true, voitureModelId: true } },
        transmittedBy: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: [{ transmittedAt: "desc" }, { createdAt: "desc" }],
    });
    return NextResponse.json(orders);
  } catch (error) {
    console.error("Error fetching ordre montages:", error);
    return NextResponse.json({ error: "Erreur lors de la récupération des ordres de montage" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await getActiveRoleUser([UserRole.MANAGER]);
    if (!actor) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    const body: unknown = await request.json().catch(() => null);
    const parsed = transmitOrdresMontageSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Données invalides", issues: parsed.error.issues }, { status: 400 });

    const orders = await prisma.$transaction(async (tx) => {
      const created: Array<{ id: string; commandeId: string; voitureId: string; numeroChassisId: string; partListVersionId: string | null; transmittedAt: Date | null }> = [];
      for (const input of parsed.data.orders) {
        const commande = await tx.commande.findUnique({
          where: { id: input.commandeId },
          select: { id: true, etapeCommande: true, voitureModelId: true, Voiture: {
            where: { OrdreMontage: { none: {} } },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: { id: true, voitureModelId: true },
          } },
        });
        if (!commande) throw new TransmissionError("Commande introuvable", 404);
        if (commande.etapeCommande !== "VERIFIER" && commande.etapeCommande !== "MONTAGE") {
          throw new TransmissionError("Commande non prête pour le montage", 409);
        }
        const modele = commande.voitureModelId
          ? await tx.voitureModel.findUnique({ where: { id: commande.voitureModelId }, select: { id: true, model: true } })
          : null;
        if (!modele) {
          throw new TransmissionError("Modèle introuvable", 400);
        }
        const voiture = commande.Voiture.find(v => v.voitureModelId === commande.voitureModelId);
        if (!voiture) throw new TransmissionError("Aucun véhicule compatible disponible dans la commande", 409);
        const chassis = await tx.numeroChassis.findUnique({ where: { id: input.numeroChassisId }, select: { id: true, chassisNumber: true, chassisFlag: true } });
        if (!chassis) throw new TransmissionError("Châssis introuvable", 404);
        if (!chassis.chassisNumber.trim() || chassis.chassisFlag !== "DISPONIBLE") throw new TransmissionError("VIN absent ou châssis indisponible", 409);
        if (await tx.ordreMontage.findFirst({ where: { numeroChassisId: chassis.id, ordreMontageFlag: { not: "ANNULE" } }, select: { id: true } })) throw new TransmissionError("Châssis déjà associé à un ordre actif", 409);
        if (input.partListVersionId) {
          const version = await tx.modelPartListVersion.findUnique({ where: { id: input.partListVersionId }, select: { voitureModelId: true } });
          if (!version || version.voitureModelId !== commande.voitureModelId) throw new TransmissionError("Version de composition incompatible", 400);
        }
        const claim = await tx.numeroChassis.updateMany({ where: { id: chassis.id, chassisFlag: "DISPONIBLE" }, data: { chassisFlag: "OCCUPE", updatedAt: new Date() } });
        if (claim.count !== 1) throw new TransmissionError("Châssis déjà occupé", 409);
        const now = new Date();
        const order = await tx.ordreMontage.create({ data: {
          id: crypto.randomUUID(), commandeId: commande.id, voitureId: voiture.id,
          numeroChassisId: chassis.id, partListVersionId: input.partListVersionId,
          ordreMontageFlag: "VALIDE", transmittedById: actor.id, transmittedAt: now, updatedAt: now,
          vehicleModelIdSnapshot: modele.id, vehicleModelNameSnapshot: modele.model,
          vinSnapshot: chassis.chassisNumber,
        } });
        const holder = await tx.numeroChassis.updateMany({
          where: { id: chassis.id, chassisFlag: "OCCUPE", currentOrdreMontageId: null },
          data: { currentOrdreMontageId: order.id },
        });
        if (holder.count !== 1) throw new TransmissionError("Détenteur du VIN incohérent", 409);
        await tx.montage.create({ data: {
          commandeId: commande.id, ordreMontageId: order.id, no_chassis: order.id,
          etapeMontage: "VALIDE",
        } });
        await tx.voiture.update({ where: { id: voiture.id }, data: { etatVoiture: "MONTAGE", updatedAt: now } });
        if (commande.etapeCommande === "VERIFIER") await tx.commande.update({ where: { id: commande.id }, data: { etapeCommande: "MONTAGE", updatedAt: now } });
        created.push({ id: order.id, commandeId: order.commandeId, voitureId: order.voitureId, numeroChassisId: order.numeroChassisId, partListVersionId: order.partListVersionId, transmittedAt: order.transmittedAt });
      }
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ success: true, orders }, { status: 201 });
  } catch (error) {
    if (error instanceof TransmissionError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2034")) {
      return NextResponse.json({ error: "Transmission concurrente : réessayez avec les données actualisées" }, { status: 409 });
    }
    console.error("Error transmitting orders:", error);
    return NextResponse.json({ error: "Transmission impossible" }, { status: 500 });
  }
}

"use server";

import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";

export async function getOrderReplacementOptions(orderId: string) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE])))
    return { success: false as const, error: "Accès refusé." };
  if (typeof orderId !== "string" || !orderId.trim())
    return { success: false as const, error: "Ordre invalide." };
  try {
    const order = await prisma.ordreMontage.findUnique({
      where: { id: orderId },
      select: {
        id: true, ordreMontageFlag: true, numeroChassisId: true,
        vehicleModelIdSnapshot: true, vehicleModelNameSnapshot: true, vinSnapshot: true,
        replacementOrdreMontage: { select: { id: true } },
        Commande: { select: { voitureModelId: true, VoitureModel: { select: { model: true } } } },
        Voiture: { select: { voitureModelId: true } },
        NumeroChassis: { select: { chassisNumber: true, chassisFlag: true, currentOrdreMontageId: true } },
        partListVersion: { select: { id: true, version: true, voitureModelId: true } },
      },
    });
    if (!order || order.ordreMontageFlag !== "ANNULE" || order.replacementOrdreMontage)
      return { success: false as const, error: "Remplacement indisponible." };
    if (order.NumeroChassis.chassisFlag === "OCCUPE" && order.NumeroChassis.currentOrdreMontageId === null)
      return { success: false as const, error: "Détenteur du VIN inconnu : vérification manuelle nécessaire." };
    const modelId = order.Commande.voitureModelId;
    if (!modelId || !order.Commande.VoitureModel)
      return { success: false as const, error: "Modèle de commande introuvable." };
    const [vins, versions] = await Promise.all([
      prisma.numeroChassis.findMany({
        where: { chassisFlag: "DISPONIBLE", currentOrdreMontageId: null, id: { not: order.numeroChassisId } },
        select: { id: true, chassisNumber: true }, orderBy: { chassisNumber: "asc" },
      }),
      prisma.modelPartListVersion.findMany({
        where: { voitureModelId: modelId },
        select: { id: true, version: true }, orderBy: { version: "desc" },
      }),
    ]);
    return { success: true as const, data: {
      modelId, modelName: order.Commande.VoitureModel.model,
      historicalModelName: order.vehicleModelNameSnapshot,
      canKeepVin: order.NumeroChassis.chassisFlag === "OCCUPE" &&
        order.NumeroChassis.currentOrdreMontageId === order.id,
      currentVin: { id: order.numeroChassisId, label: order.vinSnapshot ?? order.NumeroChassis.chassisNumber },
      vins, versions,
      previousVersionId: order.partListVersion?.voitureModelId === modelId ? order.partListVersion.id : null,
      historicalChangeAllowed: order.Voiture.voitureModelId === modelId ||
        Boolean(order.vehicleModelIdSnapshot && order.vehicleModelNameSnapshot && order.vinSnapshot),
    } };
  } catch (error) {
    console.error("getOrderReplacementOptions:", error);
    return { success: false as const, error: "Options indisponibles." };
  }
}

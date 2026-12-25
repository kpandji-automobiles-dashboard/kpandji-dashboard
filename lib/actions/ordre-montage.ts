"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { cancelOrdreMontageSchema } from "@/lib/ordre-montage-validation";
import { replaceOrdreMontageSchema, releaseCancelledOrdreVinSchema } from "@/lib/ordre-montage-validation";
import { getRemainingReservedQuantity } from "@/lib/piece-quantity";
import { lockActiveOrder } from "@/lib/team-order-guard";

type CancelResult = { success: true } | { success: false; error: string };
class CancelOrdreRejected extends Error {}

export async function cancelOrdreMontage(input: unknown): Promise<CancelResult> {
  const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
  if (!actor) return { success: false, error: "Accès réservé au chef d'usine actif." };
  const parsed = cancelOrdreMontageSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Ordre ou motif invalide." };

  try {
    return await prisma.$transaction(async (tx): Promise<CancelResult> => {
      // Share the order row lock with all team mutations before reading its state.
      await lockActiveOrder(tx, parsed.data.ordreMontageId);
      const order = await tx.ordreMontage.findUnique({
        where: { id: parsed.data.ordreMontageId },
        include: {
          Montage: { select: { id: true, etapeMontage: true, commandeId: true } },
          pieceReservations: {
            include: {
              handoffs: { select: { id: true } },
              allocations: {
                include: { sparePart: { select: { etapeSparePart: true } } },
              },
              releaseRequests: { where: { status: "PENDING" }, select: { id: true } },
            },
          },
        },
      });
      if (!order || !["CREER", "VALIDE", "EXECUTION", "VERIFICATION", "CORRECTION"].includes(order.ordreMontageFlag))
        throw new CancelOrdreRejected("Ordre absent ou annulation interdite à ce stade.");
      // Un rapprochement par no_chassis serait ambigu pour les anciens montages.
      if (order.Montage.length !== 1 || order.Montage[0].commandeId !== order.commandeId ||
          ["TERMINEE", "ANNULE"].includes(order.Montage[0].etapeMontage))
        throw new CancelOrdreRejected("Montage directement lié absent ou incohérent.");

      for (const reservation of order.pieceReservations) {
        const remaining = getRemainingReservedQuantity(reservation);
        if (!Number.isSafeInteger(remaining) || remaining < 0 ||
            (remaining > 0 && reservation.status !== "ACTIVE"))
          throw new CancelOrdreRejected("Réservation incohérente ; vérification nécessaire.");
        // Une remise en attente peut déjà correspondre à une sortie physique.
        if (reservation.handoffs.length || remaining === 0) continue;
        if (reservation.consumedQuantity !== 0 ||
            reservation.allocations.some((allocation) =>
              !["ACTIVE", "CANCELLED"].includes(allocation.status) || allocation.returnedQuantity !== 0 ||
              allocation.consumedQuantity !== 0 || allocation.sparePart.etapeSparePart !== "RANGE"))
          throw new CancelOrdreRejected("Présence des pièces au magasin non établie.");
        const allocated = reservation.allocations.reduce((sum, row) => sum + (row.quantity - row.cancelledQuantity), 0);
        if (!Number.isSafeInteger(allocated) || allocated > remaining)
          throw new CancelOrdreRejected("Quantités allouées incohérentes.");
      }

      const now = new Date();
      const changedOrder = await tx.ordreMontage.updateMany({
        where: { id: order.id, ordreMontageFlag: order.ordreMontageFlag },
        data: {
          ordreMontageFlag: "ANNULE", cancelledAt: now,
          cancelledById: actor.id, cancellationReason: parsed.data.cancellationReason,
          updatedAt: now,
        },
      });
      if (changedOrder.count !== 1) throw new Error("Ordre modifié simultanément.");
      const montage = order.Montage[0];
      const changedMontage = await tx.montage.updateMany({
        where: { id: montage.id, ordreMontageId: order.id, etapeMontage: montage.etapeMontage },
        data: { etapeMontage: "ANNULE" },
      });
      if (changedMontage.count !== 1) throw new Error("Montage modifié simultanément.");

      for (const reservation of order.pieceReservations) {
        if (reservation.handoffs.length) continue;
        const remaining = getRemainingReservedQuantity(reservation);
        if (remaining === 0) continue;
        for (const allocation of reservation.allocations) {
          if (allocation.status === "CANCELLED") continue;
          const changed = await tx.pieceReservationAllocation.updateMany({
            where: { id: allocation.id, status: "ACTIVE", cancelledQuantity: allocation.cancelledQuantity,
              returnedQuantity: 0, consumedQuantity: 0 },
            data: { status: "CANCELLED", cancelledQuantity: allocation.quantity },
          });
          if (changed.count !== 1) throw new Error("Allocation modifiée simultanément.");
        }
        const changed = await tx.pieceReservation.updateMany({
          where: { id: reservation.id, status: "ACTIVE", releasedQuantity: reservation.releasedQuantity,
                   consumedQuantity: 0 },
          data: { releasedQuantity: reservation.quantity, status: "RELEASED" },
        });
        if (changed.count !== 1) throw new Error("Réservation modifiée simultanément.");
        await tx.pieceReleaseRequest.updateMany({ where: { id: { in: reservation.releaseRequests.map((r) => r.id) },
          status: "PENDING" }, data: { status: "CANCELLED", cancelledById: actor.id,
          cancelledAt: now, cancellationReason: "Libération automatique à l'annulation de l'ordre." } });
        await tx.pieceReservationMovement.create({ data: {
          reservationId: reservation.id, type: "RELEASE", quantity: remaining,
          actorId: actor.id, reason: parsed.data.cancellationReason,
          allocations: { create: reservation.allocations.filter((a) => a.status === "ACTIVE")
            .map((a) => ({ allocationId: a.id, quantity: a.quantity - a.cancelledQuantity })) },
        } });
      }
      return { success: true };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof CancelOrdreRejected) return { success: false, error: error.message };
    console.error("cancelOrdreMontage:", error);
    return { success: false, error: "Annulation impossible ou modification concurrente." };
  }
}

type OrderResult = { success: true; id: string } | { success: false; error: string };

export async function replaceOrdreMontage(input: unknown): Promise<OrderResult> {
  const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
  if (!actor) return { success: false, error: "Accès réservé au chef d'usine actif." };
  const parsed = replaceOrdreMontageSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Données invalides." };
  const data = parsed.data;
  try {
    return await prisma.$transaction(async (tx): Promise<OrderResult> => {
      const old = await tx.ordreMontage.findUnique({
        where: { id: data.replacesOrdreMontageId },
        include: { Voiture: { select: { id: true, commandeId: true, voitureModelId: true } },
          Commande: { select: { id: true, voitureModelId: true } },
          NumeroChassis: { select: { id: true, chassisFlag: true, currentOrdreMontageId: true } },
          replacementOrdreMontage: { select: { id: true } } },
      });
      if (!old || old.ordreMontageFlag !== "ANNULE" || old.replacementOrdreMontage)
        return { success: false, error: "Ordre non annulé ou déjà remplacé." };
      if (old.Voiture.commandeId !== old.commandeId ||
          old.Commande.voitureModelId !== data.voitureModelId)
        return { success: false, error: "Modèle incompatible avec la commande." };
      const model = await tx.voitureModel.findUnique({ where: { id: data.voitureModelId }, select: { id: true, model: true } });
      const vin = await tx.numeroChassis.findUnique({ where: { id: data.numeroChassisId }, select: { id: true, chassisNumber: true, chassisFlag: true, currentOrdreMontageId: true } });
      if (!model || !vin?.chassisNumber.trim())
        return { success: false, error: "Modèle ou VIN introuvable." };
      if (await tx.ordreMontage.findFirst({ where: { voitureId: old.voitureId, ordreMontageFlag: { not: "ANNULE" } }, select: { id: true } }))
        return { success: false, error: "Ce véhicule possède déjà un ordre actif." };
      if (await tx.ordreMontage.findFirst({ where: { numeroChassisId: vin.id, ordreMontageFlag: { not: "ANNULE" } }, select: { id: true } }))
        return { success: false, error: "VIN utilisé par un ordre actif." };
      if (data.partListVersionId) {
        const version = await tx.modelPartListVersion.findUnique({ where: { id: data.partListVersionId }, select: { voitureModelId: true } });
        if (version?.voitureModelId !== model.id)
          return { success: false, error: "Composition incompatible." };
      }
      if (old.Voiture.voitureModelId !== model.id &&
          (!old.vehicleModelIdSnapshot || !old.vehicleModelNameSnapshot || !old.vinSnapshot))
        return { success: false, error: "Historique du modèle ou du VIN insuffisant pour modifier le véhicule." };

      const sameVin = vin.id === old.numeroChassisId;
      if (old.NumeroChassis.chassisFlag === "OCCUPE" && old.NumeroChassis.currentOrdreMontageId === null)
        return { success: false, error: "Détenteur de l'ancien VIN inconnu ; vérification manuelle nécessaire." };
      if (sameVin) {
        if (vin.chassisFlag !== "OCCUPE" || vin.currentOrdreMontageId !== old.id)
          return { success: false, error: "Détenteur du VIN inconnu ou différent ; vérification manuelle nécessaire." };
      } else {
        if (vin.chassisFlag !== "DISPONIBLE" || vin.currentOrdreMontageId !== null)
          return { success: false, error: "Nouveau VIN indisponible." };
        const claimed = await tx.numeroChassis.updateMany({
          where: { id: vin.id, chassisFlag: "DISPONIBLE" },
          data: { chassisFlag: "OCCUPE", updatedAt: new Date() },
        });
        if (claimed.count !== 1) throw new Error("VIN attribué simultanément.");
      }
      const now = new Date();
      if (old.Voiture.voitureModelId !== model.id) {
        const changed = await tx.voiture.updateMany({
          where: { id: old.voitureId, voitureModelId: old.Voiture.voitureModelId },
          data: { voitureModelId: model.id, updatedAt: now },
        });
        if (changed.count !== 1) throw new Error("Véhicule modifié simultanément.");
      }
      const created = await tx.ordreMontage.create({ data: {
        id: crypto.randomUUID(), commandeId: old.commandeId, voitureId: old.voitureId,
        numeroChassisId: vin.id, ordreMontageFlag: "VALIDE",
        partListVersionId: data.partListVersionId,
        replacesOrdreMontageId: old.id, transmittedById: actor.id, transmittedAt: now,
        vehicleModelIdSnapshot: model.id, vehicleModelNameSnapshot: model.model,
        vinSnapshot: vin.chassisNumber, updatedAt: now,
      } });
      const holder = await tx.numeroChassis.updateMany({
        where: { id: vin.id, chassisFlag: "OCCUPE",
          currentOrdreMontageId: sameVin ? old.id : null },
        data: { currentOrdreMontageId: created.id },
      });
      if (holder.count !== 1) throw new Error("Détenteur du VIN modifié simultanément.");
      await tx.montage.create({ data: {
        commandeId: old.commandeId, ordreMontageId: created.id,
        no_chassis: created.id, etapeMontage: "VALIDE",
      } });
      return { success: true, id: created.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code))
      return { success: false, error: "Conflit de remplacement ou de VIN. Réessayez." };
    console.error("replaceOrdreMontage:", error);
    return { success: false, error: "Remplacement impossible." };
  }
}

export async function releaseCancelledOrdreVin(input: unknown): Promise<OrderResult> {
  const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
  if (!actor) return { success: false, error: "Accès réservé au chef d'usine actif." };
  const parsed = releaseCancelledOrdreVinSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Confirmation physique et ordre requis." };
  try {
    return await prisma.$transaction(async (tx): Promise<OrderResult> => {
      const order = await tx.ordreMontage.findUnique({
        where: { id: parsed.data.ordreMontageId },
        select: { id: true, numeroChassisId: true, ordreMontageFlag: true, replacesOrdreMontageId: true },
      });
      if (!order || order.ordreMontageFlag !== "ANNULE")
        return { success: false, error: "Ordre absent ou non annulé." };
      const vin = await tx.numeroChassis.findUnique({
        where: { id: order.numeroChassisId },
        select: { currentOrdreMontageId: true },
      });
      if (!vin || vin.currentOrdreMontageId !== order.id)
        return { success: false, error: "Détenteur du VIN inconnu ou différent ; vérification manuelle nécessaire." };
      if (await tx.ordreMontage.findFirst({
        where: { numeroChassisId: order.numeroChassisId,
          ordreMontageFlag: { not: "ANNULE" } },
        select: { id: true },
      })) return { success: false, error: "VIN encore retenu par un autre ordre." };
      const changed = await tx.numeroChassis.updateMany({
        where: { id: order.numeroChassisId, chassisFlag: "OCCUPE", currentOrdreMontageId: order.id },
        data: { chassisFlag: "DISPONIBLE", currentOrdreMontageId: null, updatedAt: new Date() },
      });
      if (changed.count !== 1) return { success: false, error: "VIN absent ou déjà disponible." };
      return { success: true, id: order.numeroChassisId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")
      return { success: false, error: "Conflit concurrent. Réessayez." };
    console.error("releaseCancelledOrdreVin:", error);
    return { success: false, error: "Libération impossible." };
  }
}

"use server";

import { auth } from "@clerk/nextjs/server";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateOrderAvailability, calculateStockAvailability } from "@/lib/piece-stock-availability";

/** Lecture cohérente des stocks RANGE officiellement référencés et des réservations actives. */
export async function getPieceStockAvailability(orderId?: string) {
  const { userId } = await auth();
  if (!userId) return { success: false as const, error: "Connexion requise." };
  const actor = await prisma.user.findUnique({ where: { clerkId: userId },
    select: { isActive: true, role: true } });
  if (!actor?.isActive || (actor.role !== UserRole.CHEFUSINE && actor.role !== UserRole.MAGASINIER))
    return { success: false as const, error: "Accès refusé." };
  if (orderId !== undefined && (typeof orderId !== "string" || !orderId.trim()))
    return { success: false as const, error: "Ordre invalide." };
  try {
    const data = await prisma.$transaction(async (tx) => {
      const order = orderId ? await tx.ordreMontage.findUnique({ where: { id: orderId },
        select: { ordreMontageFlag: true, NumeroChassis: { select: { chassisNumber: true } },
          Voiture: { select: { voitureModelId: true, VoitureModel: { select: { model: true } } } },
          partListVersion: { select: { voitureModelId: true, partLines: {
          select: { pieceReferenceId: true, quantity: true } } } } } }) : null;
      if (orderId && !order) throw new Error("Ordre introuvable.");
      if (orderId && (!order?.Voiture.voitureModelId ||
        order.partListVersion?.voitureModelId !== order.Voiture.voitureModelId))
        throw new Error("Composition incompatible avec le modèle.");
      const [stocks, reservations, catalog, unreferenced] = await Promise.all([
        tx.sparePart.findMany({ where: { etapeSparePart: "RANGE", pieceReferenceId: { not: null } },
          select: { pieceReferenceId: true, quantity: true } }),
        tx.pieceReservation.findMany({ select: {
          id: true, status: true, ordreMontageId: true, pieceReferenceId: true, quantity: true,
          releasedQuantity: true, consumedQuantity: true,
          handoffs: { select: { id: true }, take: 1 },
          allocations: { select: { reservationId: true, sparePartId: true,
            quantity: true, cancelledQuantity: true, returnedQuantity: true, consumedQuantity: true, status: true,
            sparePart: { select: { pieceReferenceId: true, etapeSparePart: true } } } },
        } }),
        tx.pieceReference.findMany({ select: { id: true, partCode: true, name: true } }),
        tx.sparePart.findMany({ where: { pieceReferenceId: null },
          select: { id: true, partCode: true, partName: true, quantity: true,
            etapeSparePart: true, storageId: true } }),
      ]);
      const input = {
        stocks: stocks.map((s) => ({ pieceReferenceId: s.pieceReferenceId!, quantity: s.quantity })),
        reservations: reservations.filter((r) => r.status === "ACTIVE").map(({ allocations, handoffs, status, ...r }) => r),
        allocations: reservations.filter((r) => r.status === "ACTIVE").flatMap((r) => r.allocations.filter((a) => a.status === "ACTIVE")
          .map((a) => {
            if (a.sparePart.pieceReferenceId !== r.pieceReferenceId || a.sparePart.etapeSparePart !== "RANGE")
              throw new Error("Allocation et référence incohérentes.");
            return { reservationId: a.reservationId, pieceReferenceId: r.pieceReferenceId,
              quantity: a.quantity, cancelledQuantity: a.cancelledQuantity, returnedQuantity: a.returnedQuantity,
              consumedQuantity: a.consumedQuantity, hasHandoff: r.handoffs.length > 0 };
          })),
      };
      const availability = new Map(calculateStockAvailability(input).map((r) => [r.pieceReferenceId, r]));
      const references = catalog.map((ref) => ({ ...ref,
        accountingStock: availability.get(ref.id)?.accountingStock ?? 0,
        physicalAtStore: availability.get(ref.id)?.physicalAtStore ?? 0,
        reservedRemaining: availability.get(ref.id)?.reservedRemaining ?? 0,
        freeStock: availability.get(ref.id)?.freeStock ?? 0 }));
      return { references, unreferenced, order: orderId ? { id: orderId, status: order!.ordreMontageFlag,
        vin: order!.NumeroChassis.chassisNumber, model: order!.Voiture.VoitureModel?.model ?? null,
        lines: calculateOrderAvailability(input, orderId, order!.partListVersion?.partLines ?? [],
          reservations.filter((r) => r.ordreMontageId === orderId).map((r) => ({
            pieceReferenceId: r.pieceReferenceId, quantity: r.consumedQuantity,
          }))) } : null };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { success: true as const, data };
  } catch (error) {
    console.error("getPieceStockAvailability:", error);
    return { success: false as const, error: "Disponibilité indisponible ou incohérente." };
  }
}

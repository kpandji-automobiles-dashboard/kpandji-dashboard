"use server";

import { auth } from "@clerk/nextjs/server";
import { PieceReservationStatus, Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { planPieceReservations } from "@/lib/piece-reservation-policy";
import { getRemainingReservedQuantity } from "@/lib/piece-quantity";
import { lockActiveOrder } from "@/lib/team-order-guard";

type Result =
  | { success: true; alreadyReserved: boolean }
  | {
      success: false;
      error: string;
      shortages?: {
        pieceReferenceId: string;
        required: number;
        available: number;
      }[];
    };

export async function reservePiecesForOrder(orderId: string): Promise<Result> {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) return { success: false, error: "Connexion requise." };
    const actor = await prisma.user.findUnique({
      where: { clerkId },
      select: { id: true, role: true, isActive: true },
    });
    if (!actor?.isActive || actor.role !== UserRole.MAGASINIER) {
      return { success: false, error: "Accès réservé au magasinier actif." };
    }
    if (typeof orderId !== "string" || !orderId.trim()) {
      return { success: false, error: "Ordre de montage invalide." };
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await prisma.$transaction(
          async (tx): Promise<Result> => {
            await lockActiveOrder(tx, orderId);
            const order = await tx.ordreMontage.findUnique({
              where: { id: orderId },
              select: {
                id: true,
                ordreMontageFlag: true,
                Voiture: { select: { voitureModelId: true } },
                partListVersion: {
                  select: {
                    voitureModelId: true,
                    partLines: {
                      select: { pieceReferenceId: true, quantity: true },
                    },
                  },
                },
              },
            });
            if (
              !order ||
              !["CREER", "VALIDE"].includes(order.ordreMontageFlag)
            ) {
              return {
                success: false,
                error: "Ordre introuvable ou déjà en cours.",
              };
            }
            const list = order.partListVersion;
            if (
              !list ||
              !order.Voiture.voitureModelId ||
              list.voitureModelId !== order.Voiture.voitureModelId ||
              list.partLines.length === 0
            ) {
              return {
                success: false,
                error: "Aucune liste de pièces valide n'est liée à cet ordre.",
              };
            }

            const ids = list.partLines.map((line) => line.pieceReferenceId);
            const [stocks, reservations] = await Promise.all([
              tx.sparePart.findMany({
                where: {
                  pieceReferenceId: { in: ids },
                  etapeSparePart: "RANGE",
                },
                select: { pieceReferenceId: true, quantity: true },
              }),
              tx.pieceReservation.findMany({
                where: { pieceReferenceId: { in: ids } },
                select: {
                  id: true,
                  handoffs: {
                    select: { id: true }, take: 1,
                  },
                  allocations: { select: { id: true }, take: 1 },
                  releaseRequests: { where: { status: "PENDING" }, select: { quantity: true } },
                  consumptionDeclarations: { where: { status: "PENDING" }, select: { quantity: true } },
                  ordreMontageId: true,
                  pieceReferenceId: true,
                  quantity: true,
                  status: true,
                  releasedQuantity: true,
                  consumedQuantity: true,
                },
              }),
            ]);
            const ownReservations = reservations.filter((row) => row.ordreMontageId === orderId);
            if (ownReservations.some((row) => {
              const isUntouchedActiveReservation = row.status === PieceReservationStatus.ACTIVE &&
                row.releasedQuantity === 0 && row.consumedQuantity === 0;
              const isFullyReleasedWithoutHandoff = row.status === PieceReservationStatus.RELEASED &&
                row.releasedQuantity === row.quantity && row.consumedQuantity === 0 && row.handoffs.length === 0;
              return !isUntouchedActiveReservation && !isFullyReleasedWithoutHandoff;
            })) {
              return {
                success: false,
                error: "Une réservation déjà remise ou partiellement régularisée empêche une nouvelle réservation.",
              };
            }
            if (ids.some((id) => ownReservations.filter((row) => row.pieceReferenceId === id && row.status === PieceReservationStatus.ACTIVE).length > 1))
              return { success: false, error: "Réservations actives en double ; vérification nécessaire." };
            if (stocks.some((row) => !row.pieceReferenceId)) {
              return { success: false, error: "Stock de pièces incohérent." };
            }

            const decision = planPieceReservations({
              orderId,
              requirements: list.partLines,
              stocks: stocks.map((row) => ({
                pieceReferenceId: row.pieceReferenceId!,
                quantity: row.quantity,
              })),
              activeReservations: reservations
                .filter((row) => row.status === PieceReservationStatus.ACTIVE)
                .map((row) => ({
                  orderId: row.ordreMontageId,
                  pieceReferenceId: row.pieceReferenceId,
                  quantity: getRemainingReservedQuantity({
                    quantity: row.quantity,
                    consumedQuantity: row.consumedQuantity,
                    releasedQuantity: row.releasedQuantity,
                  }),
                })),
            });
            if (!decision.ok) {
              return decision.reason === "INSUFFICIENT_STOCK"
                ? {
                    success: false,
                    error: "Stock insuffisant pour réserver toutes les pièces.",
                    shortages: decision.shortages,
                  }
                : {
                    success: false,
                    error: "Données de stock ou de liste invalides.",
                  };
            }
            if (decision.changes.some((change) => !change.alreadyReserved &&
              ownReservations.some((row) => row.pieceReferenceId === change.pieceReferenceId &&
                row.status === PieceReservationStatus.ACTIVE && (row.handoffs.length > 0 || row.allocations.length > 0))))
              return { success: false, error: "Une réservation remise ou allouée ne peut plus être augmentée." };
            for (const change of decision.changes) {
              if (change.alreadyReserved) continue;
              const active = ownReservations.find((row) => row.pieceReferenceId === change.pieceReferenceId && row.status === PieceReservationStatus.ACTIVE);
              if (!active) {
                await tx.pieceReservation.create({ data: {
                  ordreMontageId: orderId,
                  pieceReferenceId: change.pieceReferenceId,
                  quantity: change.quantity,
                  createdById: actor.id,
                } });
              } else {
                const engaged = active.releaseRequests.reduce((n, row) => n + row.quantity, 0) +
                  active.consumptionDeclarations.reduce((n, row) => n + row.quantity, 0);
                if (!Number.isSafeInteger(engaged) || engaged < 0 ||
                  change.quantity - active.releasedQuantity - active.consumedQuantity < engaged)
                  throw new Error("Quantité engagée par des opérations en attente.");
                const changed = await tx.pieceReservation.updateMany({
                  where: { id: active.id, status: PieceReservationStatus.ACTIVE,
                    quantity: active.quantity, releasedQuantity: 0, consumedQuantity: 0,
                    handoffs: { none: {} }, allocations: { none: {} } },
                  data: { quantity: change.quantity },
                });
                if (changed.count !== 1) throw new Error("Réservation modifiée simultanément.");
              }
            }
            return {
              success: true,
              alreadyReserved: decision.changes.every(
                (change) => change.alreadyReserved,
              ),
            };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        const conflict =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || error.code === "P2002");
        if (!conflict) throw error;
        if (attempt === 2)
          return {
            success: false,
            error: "Réservation concurrente détectée. Réessayez.",
          };
      }
    }
    return { success: false, error: "Impossible de réserver les pièces." };
  } catch (error) {
    console.error("reservePiecesForOrder:", error);
    return { success: false, error: "Impossible de réserver les pièces." };
  }
}

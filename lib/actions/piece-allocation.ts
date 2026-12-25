"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { lockActiveOrder } from "@/lib/team-order-guard";
import {
  getRemainingReservedQuantity,
  getRemainingAllocatedQuantity,
} from "@/lib/piece-quantity";

type Input = {
  equipeId: string;
  montageId: string;
  spareParts: { id: string; quantity: number }[];
};
type Result =
  | { success: true; alreadyAllocated: boolean }
  | { success: false; error: string };

/** Alloue des pièces physiques à une réservation, sans diminuer le stock comptable. */
export async function allocateReservedPieces(input: Input): Promise<Result> {
  try {
    const actor = await getActiveRoleUser([UserRole.MAGASINIER]);
    if (!actor)
      return { success: false, error: "Accès réservé au magasinier actif." };
    if (
      !input ||
      typeof input.equipeId !== "string" ||
      !input.equipeId.trim() ||
      typeof input.montageId !== "string" ||
      !input.montageId.trim() ||
      !Array.isArray(input.spareParts) ||
      input.spareParts.length === 0 ||
      input.spareParts.some(
        (part) =>
          !part ||
          typeof part.id !== "string" ||
          !part.id.trim() ||
          !Number.isSafeInteger(part.quantity) ||
          part.quantity <= 0,
      ) ||
      new Set(input.spareParts.map((part) => part.id)).size !==
        input.spareParts.length
    ) {
      return { success: false, error: "Pièces ou quantités invalides." };
    }

    return await prisma.$transaction(
      async (tx): Promise<Result> => {
        const [montage, equipe] = await Promise.all([
          tx.montage.findUnique({
            where: { id: input.montageId },
            select: {
              ordreMontageId: true,
              no_chassis: true,
              commandeId: true,
            },
          }),
          tx.equipe.findUnique({
            where: { id: input.equipeId },
            select: { ordreMontageId: true, montageId: true },
          }),
        ]);
        const orderId = montage?.ordreMontageId ?? montage?.no_chassis;
        if (orderId) await lockActiveOrder(tx, orderId);
        const order = orderId
          ? await tx.ordreMontage.findUnique({
              where: { id: orderId },
              select: { commandeId: true, ordreMontageFlag: true },
            })
          : null;
        if (
          !orderId ||
          !equipe ||
          equipe.ordreMontageId !== orderId ||
          !order ||
          order.commandeId !== montage?.commandeId ||
          order.ordreMontageFlag === "ANNULE" ||
          (equipe.montageId && equipe.montageId !== input.montageId)
        ) {
          return {
            success: false,
            error: "Équipe ou ordre de montage incohérent.",
          };
        }

        const ids = input.spareParts.map((part) => part.id);
        const [parts, reservations, existing] = await Promise.all([
          tx.sparePart.findMany({
            where: { id: { in: ids } },
            select: {
              id: true,
              pieceReferenceId: true,
              etapeSparePart: true,
              quantity: true,
            },
          }),
          tx.pieceReservation.findMany({
            where: { ordreMontageId: orderId, status: "ACTIVE" },
            select: {
              id: true,
              pieceReferenceId: true,
              quantity: true,
              handoffs: { select: { id: true }, take: 1 },
              releasedQuantity: true,
              consumedQuantity: true,
            },
          }),
          tx.pieceReservationAllocation.findMany({
            where: { sparePartId: { in: ids }, status: "ACTIVE" },
            select: {
              reservationId: true,
              equipeId: true,
              sparePartId: true,
              quantity: true,
              returnedQuantity: true,
              cancelledQuantity: true,
              consumedQuantity: true,
            },
          }),
        ]);
        if (
          parts.length !== ids.length ||
          parts.some(
            (part) =>
              part.etapeSparePart !== "RANGE" ||
              !part.pieceReferenceId ||
              part.quantity < 0,
          )
        ) {
          return {
            success: false,
            error: "Pièce absente, non rangée ou non référencée.",
          };
        }

        const byReference = new Map(
          reservations.map((row) => [row.pieceReferenceId, row]),
        );
        const byPart = new Map(parts.map((part) => [part.id, part]));
        const newAllocations: {
          reservationId: string;
          equipeId: string;
          sparePartId: string;
          quantity: number;
        }[] = [];
        for (const requested of input.spareParts) {
          const part = byPart.get(requested.id)!;
          const reservation = byReference.get(part.pieceReferenceId!);
          if (!reservation || reservation.handoffs.length) {
            return {
              success: false,
              error: "Réservation absente ou pièces déjà remises.",
            };
          }
          const same = existing.find(
            (row) =>
              row.reservationId === reservation.id &&
              row.sparePartId === part.id,
          );
          if (same) {
            if (
              same.equipeId !== input.equipeId ||
              same.quantity !== requested.quantity ||
              same.returnedQuantity > 0 ||
              same.cancelledQuantity > 0 ||
              same.consumedQuantity > 0
            ) {
              return {
                success: false,
                error: "Cette pièce est déjà allouée différemment.",
              };
            }
            continue;
          }
          const physicalTotal = existing
            .filter((row) => row.sparePartId === part.id)
            .reduce(
              (sum, row) =>
                sum +
                getRemainingAllocatedQuantity({
                  quantity: row.quantity,
                  consumedQuantity: row.consumedQuantity,
                  returnedQuantity: row.returnedQuantity,
                  cancelledQuantity: row.cancelledQuantity,
                }),
              0,
            );
          if (physicalTotal + requested.quantity > part.quantity) {
            return { success: false, error: "Quantité physique déjà allouée." };
          }
          newAllocations.push({
            reservationId: reservation.id,
            equipeId: input.equipeId,
            sparePartId: part.id,
            quantity: requested.quantity,
          });
        }

        for (const reservation of reservations) {
          const previous = await tx.pieceReservationAllocation.aggregate({
            where: { reservationId: reservation.id, status: "ACTIVE" },
            _sum: {
              quantity: true,
              returnedQuantity: true,
              cancelledQuantity: true,
              consumedQuantity: true,
            },
          });

          const previousRemainingQuantity = getRemainingAllocatedQuantity({
            quantity: previous._sum.quantity ?? 0,
            returnedQuantity: previous._sum.returnedQuantity ?? 0,
            cancelledQuantity: previous._sum.cancelledQuantity ?? 0,
            consumedQuantity: previous._sum.consumedQuantity ?? 0,
          });
          const added = newAllocations
            .filter((row) => row.reservationId === reservation.id)
            .reduce((sum, row) => sum + row.quantity, 0);
          if (previousRemainingQuantity + added > getRemainingReservedQuantity(reservation)) {
            return {
              success: false,
              error: "Quantité supérieure à la réservation.",
            };
          }
        }
        if (newAllocations.length)
          await tx.pieceReservationAllocation.createMany({
            data: newAllocations,
          });
        return { success: true, alreadyAllocated: newAllocations.length === 0 };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || error.code === "P2034")
    ) {
      return {
        success: false,
        error: "Attribution concurrente. Rechargez et réessayez.",
      };
    }
    console.error("allocateReservedPieces:", error);
    return { success: false, error: "Impossible d'allouer les pièces." };
  }
}

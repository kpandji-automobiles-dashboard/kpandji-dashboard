"use server";

import { auth } from "@clerk/nextjs/server";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lockActiveOrder } from "@/lib/team-order-guard";
import {
  getRemainingReservedQuantity,
  getRemainingAllocatedQuantity,
} from "@/lib/piece-quantity";

async function actorWithRole(role: UserRole) {
  const { userId } = await auth();
  if (!userId) return null;
  const actor = await prisma.user.findUnique({
    where: { clerkId: userId },
    select: { id: true, role: true, isActive: true },
  });
  return actor?.isActive && actor.role === role ? actor : null;
}

const validId = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
type Result =
  | { success: true; id: string; alreadyDone?: boolean }
  | { success: false; error: string };

/** Le chef d'usine associe l'ordre et le compte du chef à une équipe existante. */
export async function assignTeamToOrder(
  equipeId: string,
  ordreMontageId: string,
  chefClerkId: string,
): Promise<Result> {
  try {
    const actor = await actorWithRole(UserRole.CHEFUSINE);
    if (!actor)
      return { success: false, error: "Accès réservé au chef d'usine actif." };
    if (![equipeId, ordreMontageId, chefClerkId].every(validId))
      return { success: false, error: "Identifiants invalides." };
    return await prisma.$transaction(
      async (tx): Promise<Result> => {
        await lockActiveOrder(tx, ordreMontageId);
        const [team, order, chef] = await Promise.all([
          tx.equipe.findUnique({
            where: { id: equipeId },
            select: {
              id: true,
              ordreMontageId: true,
              pieceHandoffs: { select: { id: true }, take: 1 },
              Montage: { select: { ordreMontageId: true } },
            },
          }),
          tx.ordreMontage.findUnique({
            where: { id: ordreMontageId },
            select: { id: true, ordreMontageFlag: true },
          }),
          tx.user.findUnique({
            where: { clerkId: chefClerkId },
            select: { id: true, role: true, isActive: true },
          }),
        ]);
        if (
          !team ||
          !order ||
          !chef?.isActive ||
          chef.role !== UserRole.CHEFEQUIPE
        ) {
          return {
            success: false,
            error: "Équipe, ordre ou compte du chef invalide.",
          };
        }
        if (
          !["CREER", "VALIDE"].includes(order.ordreMontageFlag) ||
          team.pieceHandoffs.length
        ) {
          return {
            success: false,
            error: "Affectation impossible à ce stade.",
          };
        }
        if (team.ordreMontageId && team.ordreMontageId !== ordreMontageId) {
          return {
            success: false,
            error: "Cette équipe est déjà affectée à un autre ordre.",
          };
        }
        if (
          team.Montage?.ordreMontageId &&
          team.Montage.ordreMontageId !== ordreMontageId
        ) {
          return {
            success: false,
            error: "Cette équipe est liée au montage d'un autre ordre.",
          };
        }
        const updated = await tx.equipe.updateMany({
          where: {
            id: equipeId,
            ordreMontageId: team.ordreMontageId,
            pieceHandoffs: { none: {} },
          },
          data: { ordreMontageId, chefUserId: chef.id },
        });
        if (updated.count !== 1) {
          return {
            success: false,
            error: "L'équipe a été modifiée entre-temps. Rechargez la page.",
          };
        }
        return { success: true, id: equipeId };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    console.error("assignTeamToOrder:", error);
    return { success: false, error: "Impossible d'affecter l'équipe." };
  }
}

/** Une réservation entière est remise une seule fois à l'équipe affectée à l'ordre. */
export async function deliverReservedPieces(
  reservationId: string,
  equipeId: string,
): Promise<Result> {
  try {
    const actor = await actorWithRole(UserRole.MAGASINIER);
    if (!actor)
      return { success: false, error: "Accès réservé au magasinier actif." };
    if (!validId(reservationId) || !validId(equipeId))
      return { success: false, error: "Identifiants invalides." };
    return await prisma.$transaction(
      async (tx): Promise<Result> => {
        const target = await tx.pieceReservation.findUnique({ where: { id: reservationId }, select: { ordreMontageId: true } });
        if (!target) return { success: false, error: "Réservation introuvable." };
        await lockActiveOrder(tx, target.ordreMontageId);
        const [reservation, team, existing] = await Promise.all([
          tx.pieceReservation.findUnique({
            where: { id: reservationId },
            select: {
              id: true,
              quantity: true,
              status: true,
              ordreMontageId: true,
              ordreMontage: { select: { ordreMontageFlag: true } },
              releasedQuantity: true,
              consumedQuantity: true,
              allocations: {
                where: { status: "ACTIVE" },
                select: {
                  equipeId: true,
                  quantity: true,
                  returnedQuantity: true,
                  consumedQuantity: true,
                },
              },
            },
          }),
          tx.equipe.findUnique({
            where: { id: equipeId },
            select: {
              id: true,
              ordreMontageId: true,
              chefUser: { select: { role: true, isActive: true } },
            },
          }),
          tx.pieceHandoff.findUnique({
            where: { reservationId },
            select: { id: true, equipeId: true },
          }),
        ]);
        if (!reservation || reservation.ordreMontage.ordreMontageFlag === "ANNULE")
          return { success: false, error: "Remise interdite pour un ordre annulé." };
        if (existing)
          return existing.equipeId === equipeId
            ? { success: true, id: existing.id, alreadyDone: true }
            : {
                success: false,
                error: "Ces pièces ont déjà été remises à une autre équipe.",
              };
        if (
          !reservation ||
          reservation.status !== "ACTIVE" ||
          getRemainingReservedQuantity(reservation) <= 0 ||
          team?.ordreMontageId !== reservation.ordreMontageId ||
          !team.chefUser?.isActive ||
          team.chefUser.role !== UserRole.CHEFEQUIPE ||
          reservation.releasedQuantity > 0 ||
          reservation.consumedQuantity > 0
        ) {
          return {
            success: false,
            error: "Réservation ou équipe non prête pour la remise.",
          };
        }

        const remainingReservedQuantity = getRemainingReservedQuantity(reservation)
        if (
          reservation.allocations.some((row) => row.equipeId !== equipeId || row.returnedQuantity > 0 || row.consumedQuantity > 0) ||
          reservation.allocations.reduce(
            (sum, row) => sum + getRemainingAllocatedQuantity(row),
            0,
          ) !== remainingReservedQuantity

        ) {
          return {
            success: false,
            error:
              "Allouez d'abord toutes les pièces physiques réservées à cette équipe.",
          };
        }
        const handoff = await tx.pieceHandoff.create({
          data: {
            reservationId,
            equipeId,
            quantity: remainingReservedQuantity,
            deliveredById: actor.id,
          },
          select: { id: true },
        });
        return { success: true, id: handoff.id };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        success: false,
        error: "Remise simultanée détectée. Rechargez la page.",
      };
    }
    console.error("deliverReservedPieces:", error);
    return { success: false, error: "Impossible d'enregistrer la remise." };
  }
}

/** Seul le compte explicitement désigné comme chef de l'équipe confirme la réception. */
export async function confirmPieceReceipt(handoffId: string): Promise<Result> {
  try {
    const actor = await actorWithRole(UserRole.CHEFEQUIPE);
    if (!actor)
      return { success: false, error: "Accès réservé au chef d'équipe actif." };
    if (!validId(handoffId))
      return { success: false, error: "Remise invalide." };
    return await prisma.$transaction(async (tx): Promise<Result> => {
      const target = await tx.pieceHandoff.findUnique({
        where: { id: handoffId }, select: { reservation: { select: { ordreMontageId: true } } },
      });
      if (!target) return { success: false, error: "Remise introuvable." };
      await lockActiveOrder(tx, target.reservation.ordreMontageId);
      const handoff = await tx.pieceHandoff.findUnique({
        where: { id: handoffId },
        select: {
          id: true, status: true, receivedById: true,
          equipe: { select: { chefUserId: true } },
        },
      });
      if (!handoff || handoff.equipe.chefUserId !== actor.id)
        return { success: false, error: "Remise introuvable ou accès refusé." };
      if (handoff.status === "RECUE")
        return handoff.receivedById === actor.id
          ? { success: true, id: handoff.id, alreadyDone: true }
          : { success: false, error: "Réception déjà confirmée par un autre compte." };
      const updated = await tx.pieceHandoff.updateMany({
        where: { id: handoffId, status: "EN_ATTENTE_RECEPTION" },
        data: { status: "RECUE", receivedById: actor.id, receivedAt: new Date() },
      });
      return updated.count === 1
        ? { success: true, id: handoffId }
        : { success: false, error: "Réception déjà modifiée. Rechargez la page." };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    console.error("confirmPieceReceipt:", error);
    return { success: false, error: "Impossible de confirmer la réception." };
  }
}

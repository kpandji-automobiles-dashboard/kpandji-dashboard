"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { requestPieceReleaseSchema } from "@/lib/piece-reservation-validation";
import { getRemainingReservedQuantity } from "@/lib/piece-quantity";
import { lockOrderForRegularization } from "@/lib/team-order-guard";

class ReleaseRequestRejected extends Error {}

export async function requestPieceRelease(input: unknown) {
  const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  const parsed = requestPieceReleaseSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Demande invalide." };
  try {
    return await prisma.$transaction(async (tx) => {
      const reservationId = parsed.data.reservationId;
      const parent = await tx.pieceReservation.findUnique({ where: { id: reservationId },
        select: { ordreMontageId: true } });
      if (!parent) return { success: false as const, error: "Réservation introuvable." };
      await lockOrderForRegularization(tx, parent.ordreMontageId);
      const reservation = await tx.pieceReservation.findUnique({ where: { id: reservationId },
        include: { releaseRequests: { where: { status: "PENDING" },
          select: { quantity: true } },
          consumptionDeclarations: { where: { status: "PENDING" }, select: { quantity: true } } } });
      if (!reservation || reservation.ordreMontageId !== parent.ordreMontageId || reservation.status !== "ACTIVE")
        throw new ReleaseRequestRejected("Réservation indisponible.");
      const remaining = getRemainingReservedQuantity(reservation);
      const pending = reservation.releaseRequests.reduce((n, r) => n + r.quantity, 0);
      const pendingConsumption = reservation.consumptionDeclarations.reduce((n, d) => n + d.quantity, 0);
      if (!Number.isSafeInteger(remaining) || !Number.isSafeInteger(pending) ||
        !Number.isSafeInteger(pendingConsumption) || remaining < 0 || pending < 0 ||
        pendingConsumption < 0 || parsed.data.quantity > remaining - pending - pendingConsumption)
        throw new ReleaseRequestRejected("Quantité demandée supérieure au solde libre.");
      const request = await tx.pieceReleaseRequest.create({ data: {
        reservationId, quantity: parsed.data.quantity, reason: parsed.data.reason,
        requestedById: actor.id,
      }, select: { id: true, requestedAt: true } });
      return { success: true as const, data: request };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof ReleaseRequestRejected)
      return { success: false as const, error: error.message };
    console.error("requestPieceRelease:", error);
    return { success: false as const, error: "Demande impossible ou modification concurrente." };
  }
}

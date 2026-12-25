"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { validatePieceConsumptionSchema } from "@/lib/piece-reservation-validation";
import { getRemainingAllocatedQuantity, getRemainingReservedQuantity } from "@/lib/piece-quantity";
import { allocationStatus, reservationStatus } from "@/lib/piece-regularization-status";
import { lockOrderForRegularization } from "@/lib/team-order-guard";

class ValidationRejected extends Error {}

export async function validatePieceConsumption(input: unknown) {
  const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  const parsed = validatePieceConsumptionSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Validation invalide." };
  try {
    return await prisma.$transaction(async (tx) => {
      const head = await tx.pieceConsumptionDeclaration.findUnique({ where: { id: parsed.data.declarationId },
        select: { reservation: { select: { ordreMontageId: true } } } });
      if (!head) throw new ValidationRejected("Déclaration introuvable.");
      await lockOrderForRegularization(tx, head.reservation.ordreMontageId);
      const declaration = await tx.pieceConsumptionDeclaration.findUnique({ where: { id: parsed.data.declarationId },
        include: { lines: { include: { allocation: { include: { sparePart: true } } } },
          reservation: { include: {
            handoffs: { select: { status: true, equipeId: true,
              equipe: { select: { ordreMontageId: true } } }, take: 1 },
            releaseRequests: { where: { status: "PENDING" }, select: { quantity: true } },
            consumptionDeclarations: { where: { status: "PENDING" }, select: { id: true, quantity: true,
              lines: { select: { allocationId: true, quantity: true } } } },
          } } } });
      if (!declaration || declaration.status !== "PENDING" ||
        declaration.reservation.ordreMontageId !== head.reservation.ordreMontageId ||
        declaration.reservation.status !== "ACTIVE" || declaration.lines.length === 0)
        throw new ValidationRejected("Déclaration non exécutable.");
      const r = declaration.reservation;
      const handoff = r.handoffs[0];
      if (r.handoffs.length !== 1 || !handoff || handoff.status !== "RECUE" ||
        handoff.equipe.ordreMontageId !== r.ordreMontageId)
        throw new ValidationRejected("Réception ou équipe incohérente.");
      const total = declaration.lines.reduce((n, l) => n + l.quantity, 0);
      const otherDeclarations = r.consumptionDeclarations.filter((d) => d.id !== declaration.id);
      const otherPending = otherDeclarations.reduce((n, d) => n + d.quantity, 0);
      const pendingReleases = r.releaseRequests.reduce((n, d) => n + d.quantity, 0);
      if (!Number.isSafeInteger(total) || total !== declaration.quantity || total <= 0 ||
        total > getRemainingReservedQuantity(r) - otherPending - pendingReleases)
        throw new ValidationRejected("Quantité de réservation déjà engagée.");
      for (const line of declaration.lines) {
        const a = line.allocation;
        const otherAllocationPending = otherDeclarations.flatMap((d) => d.lines)
          .filter((l) => l.allocationId === a.id).reduce((n, l) => n + l.quantity, 0);
        if (a.reservationId !== r.id || a.equipeId !== handoff.equipeId || a.status !== "ACTIVE" ||
          a.sparePart.pieceReferenceId !== r.pieceReferenceId || a.sparePart.etapeSparePart !== "RANGE" ||
          line.quantity <= 0 || line.quantity > getRemainingAllocatedQuantity(a) - otherAllocationPending)
          throw new ValidationRejected("Lot ou quantité incohérent.");
        const stock = await tx.sparePart.updateMany({ where: {
          id: a.sparePartId, pieceReferenceId: r.pieceReferenceId, etapeSparePart: "RANGE",
          quantity: { gte: line.quantity },
        }, data: { quantity: { decrement: line.quantity }, updatedAt: new Date() } });
        if (stock.count !== 1) throw new ValidationRejected("Stock comptable insuffisant.");
        const next = { quantity: a.quantity, cancelledQuantity: a.cancelledQuantity,
          returnedQuantity: a.returnedQuantity, consumedQuantity: a.consumedQuantity + line.quantity };
        const changed = await tx.pieceReservationAllocation.updateMany({ where: {
          id: a.id, status: "ACTIVE", cancelledQuantity: a.cancelledQuantity,
          returnedQuantity: a.returnedQuantity, consumedQuantity: a.consumedQuantity,
        }, data: { consumedQuantity: next.consumedQuantity, status: allocationStatus(next) } });
        if (changed.count !== 1) throw new ValidationRejected("Allocation modifiée simultanément.");
      }
      const nextReservation = { quantity: r.quantity, releasedQuantity: r.releasedQuantity,
        consumedQuantity: r.consumedQuantity + total };
      const reservationChanged = await tx.pieceReservation.updateMany({ where: {
        id: r.id, status: "ACTIVE", releasedQuantity: r.releasedQuantity, consumedQuantity: r.consumedQuantity,
      }, data: { consumedQuantity: nextReservation.consumedQuantity, status: reservationStatus(nextReservation) } });
      if (reservationChanged.count !== 1) throw new ValidationRejected("Réservation modifiée simultanément.");
      const declarationChanged = await tx.pieceConsumptionDeclaration.updateMany({ where: {
        id: declaration.id, status: "PENDING",
      }, data: { status: "VALIDATED", validatedById: actor.id, validatedAt: new Date() } });
      if (declarationChanged.count !== 1) throw new ValidationRejected("Déclaration déjà traitée.");
      const movement = await tx.pieceReservationMovement.create({ data: {
        reservationId: r.id, type: "CONSUME", quantity: total, actorId: actor.id,
        consumptionDeclarationId: declaration.id,
        allocations: { create: declaration.lines.map((line) => ({
          allocationId: line.allocationId, quantity: line.quantity,
        })) },
      }, select: { id: true } });
      return { success: true as const, movementId: movement.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof ValidationRejected) return { success: false as const, error: error.message };
    console.error("validatePieceConsumption:", error);
    return { success: false as const, error: "Validation impossible ou conflit concurrent." };
  }
}

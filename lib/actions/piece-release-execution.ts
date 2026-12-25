"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { executePieceReleaseSchema } from "@/lib/piece-reservation-validation";
import { getRemainingAllocatedQuantity, getRemainingReservedQuantity } from "@/lib/piece-quantity";
import { allocationStatus, reservationStatus } from "@/lib/piece-regularization-status";
import { lockOrderForRegularization } from "@/lib/team-order-guard";

class ReleaseRejected extends Error {}

export async function executePieceRelease(input: unknown) {
  const actor = await getActiveRoleUser([UserRole.MAGASINIER]);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  const parsed = executePieceReleaseSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Exécution invalide." };
  try {
    return await prisma.$transaction(async (tx) => {
      const requestId = parsed.data.releaseRequestId;
      const head = await tx.pieceReleaseRequest.findUnique({ where: { id: requestId },
        select: { reservation: { select: { ordreMontageId: true } } } });
      if (!head) throw new ReleaseRejected("Demande introuvable.");
      await lockOrderForRegularization(tx, head.reservation.ordreMontageId);
      const request = await tx.pieceReleaseRequest.findUnique({ where: { id: requestId },
        include: { reservation: { include: {
          handoffs: { select: { id: true, equipeId: true,
            equipe: { select: { ordreMontageId: true } } }, take: 1 },
          allocations: { include: { equipe: { select: { ordreMontageId: true } },
            sparePart: { select: { pieceReferenceId: true, etapeSparePart: true } } } },
          releaseRequests: { where: { status: "PENDING" }, select: { id: true, quantity: true } },
          consumptionDeclarations: { where: { status: "PENDING" }, include: {
            lines: { select: { allocationId: true, quantity: true } },
          } },
        } } } });
      if (!request || request.status !== "PENDING" || request.reservation.status !== "ACTIVE" ||
        request.reservation.ordreMontageId !== head.reservation.ordreMontageId)
        throw new ReleaseRejected("Demande non exécutable.");
      const r = request.reservation;
      const remaining = getRemainingReservedQuantity(r);
      const otherReleases = r.releaseRequests.filter((x) => x.id !== request.id)
        .reduce((n, x) => n + x.quantity, 0);
      const pendingConsumption = r.consumptionDeclarations.reduce((n, x) => n + x.quantity, 0);
      if (!Number.isSafeInteger(remaining) || remaining < request.quantity + otherReleases + pendingConsumption)
        throw new ReleaseRejected("Quantité engagée ou insuffisante.");
      const allocationById = new Map(r.allocations.map((a) => [a.id, a]));
      const activeTotal = r.allocations.filter((a) => a.status === "ACTIVE")
        .reduce((n, a) => n + getRemainingAllocatedQuantity(a), 0);
      if (!Number.isSafeInteger(activeTotal) || activeTotal > remaining ||
        parsed.data.unallocatedQuantity > remaining - activeTotal)
        throw new ReleaseRejected("Part non allouée incohérente.");
      const selected = parsed.data.allocations;
      const total = selected.reduce((n, line) => n + line.quantity, parsed.data.unallocatedQuantity);
      if (!Number.isSafeInteger(total) || total !== request.quantity)
        throw new ReleaseRejected("La répartition doit égaler la demande.");
      const hasHandoff = r.handoffs.length > 0;
      if (hasHandoff && (r.handoffs.length !== 1 ||
        r.handoffs[0].equipe.ordreMontageId !== r.ordreMontageId))
        throw new ReleaseRejected("Remise ou équipe incohérente.");
      for (const line of selected) {
        const a = allocationById.get(line.allocationId);
        if (!a || a.status !== "ACTIVE" || a.reservationId !== r.id ||
          a.equipe.ordreMontageId !== r.ordreMontageId ||
          (hasHandoff && a.equipeId !== r.handoffs[0].equipeId) ||
          a.sparePart.pieceReferenceId !== r.pieceReferenceId || a.sparePart.etapeSparePart !== "RANGE" ||
          getRemainingAllocatedQuantity(a) < line.quantity)
          throw new ReleaseRejected("Allocation ou lot incohérent.");
        if (hasHandoff) {
          const engaged = r.consumptionDeclarations.flatMap((d) => d.lines)
            .filter((l) => l.allocationId === a.id).reduce((n, l) => n + l.quantity, 0);
          if (getRemainingAllocatedQuantity(a) - engaged < line.quantity)
            throw new ReleaseRejected("Lot engagé par une consommation en attente.");
        }
      }
      const now = new Date();
      for (const line of selected) {
        const a = allocationById.get(line.allocationId)!;
        const next = { quantity: a.quantity, cancelledQuantity: a.cancelledQuantity + (hasHandoff ? 0 : line.quantity),
          returnedQuantity: a.returnedQuantity + (hasHandoff ? line.quantity : 0), consumedQuantity: a.consumedQuantity };
        const changed = await tx.pieceReservationAllocation.updateMany({ where: {
          id: a.id, status: "ACTIVE", cancelledQuantity: a.cancelledQuantity,
          returnedQuantity: a.returnedQuantity, consumedQuantity: a.consumedQuantity,
        }, data: { cancelledQuantity: next.cancelledQuantity, returnedQuantity: next.returnedQuantity,
          status: allocationStatus(next) } });
        if (changed.count !== 1) throw new ReleaseRejected("Allocation modifiée simultanément.");
      }
      const nextReservation = { quantity: r.quantity, releasedQuantity: r.releasedQuantity + request.quantity,
        consumedQuantity: r.consumedQuantity };
      const reservationChanged = await tx.pieceReservation.updateMany({ where: {
        id: r.id, status: "ACTIVE", releasedQuantity: r.releasedQuantity, consumedQuantity: r.consumedQuantity,
      }, data: { releasedQuantity: nextReservation.releasedQuantity, status: reservationStatus(nextReservation) } });
      if (reservationChanged.count !== 1) throw new ReleaseRejected("Réservation modifiée simultanément.");
      const requestChanged = await tx.pieceReleaseRequest.updateMany({ where: { id: request.id, status: "PENDING" },
        data: { status: "EXECUTED", executedById: actor.id, executedAt: now } });
      if (requestChanged.count !== 1) throw new ReleaseRejected("Demande déjà traitée.");
      const movement = await tx.pieceReservationMovement.create({ data: {
        reservationId: r.id, type: "RELEASE", quantity: request.quantity, actorId: actor.id,
        reason: request.reason, releaseRequestId: request.id,
        allocations: { create: selected.map((line) => ({ allocationId: line.allocationId, quantity: line.quantity })) },
      }, select: { id: true } });
      return { success: true as const, movementId: movement.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof ReleaseRejected) return { success: false as const, error: error.message };
    console.error("executePieceRelease:", error);
    return { success: false as const, error: "Libération impossible ou conflit concurrent." };
  }
}

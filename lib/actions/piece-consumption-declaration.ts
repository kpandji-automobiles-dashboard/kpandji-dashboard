"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { declarePieceConsumptionSchema, cancelPieceConsumptionSchema } from "@/lib/piece-reservation-validation";
import { getRemainingReservedQuantity, getRemainingAllocatedQuantity } from "@/lib/piece-quantity";
import { lockOrderForRegularization } from "@/lib/team-order-guard";

class DeclarationRejected extends Error {}

export async function declarePieceConsumption(input: unknown) {
  const actor = await getActiveRoleUser([UserRole.CHEFEQUIPE]);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  const parsed = declarePieceConsumptionSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Déclaration invalide." };
  try {
    return await prisma.$transaction(async (tx) => {
      const head = await tx.pieceReservation.findUnique({ where: { id: parsed.data.reservationId },
        select: { ordreMontageId: true } });
      if (!head) throw new DeclarationRejected("Réservation introuvable.");
      await lockOrderForRegularization(tx, head.ordreMontageId);
      const r = await tx.pieceReservation.findUnique({ where: { id: parsed.data.reservationId }, include: {
        handoffs: { include: { equipe: { select: { id: true, chefUserId: true, ordreMontageId: true } } } },
        allocations: { include: { sparePart: { select: { pieceReferenceId: true, etapeSparePart: true } } } },
        releaseRequests: { where: { status: "PENDING" }, select: { quantity: true } },
        consumptionDeclarations: { where: { status: "PENDING" }, include: {
          lines: { select: { allocationId: true, quantity: true } },
        } },
      } });
      if (!r || r.ordreMontageId !== head.ordreMontageId || r.status !== "ACTIVE")
        throw new DeclarationRejected("Réservation indisponible.");
      const handoff = r.handoffs[0];
      if (r.handoffs.length !== 1 || handoff.status !== "RECUE" ||
        handoff.equipe.chefUserId !== actor.id || handoff.equipe.ordreMontageId !== r.ordreMontageId)
        throw new DeclarationRejected("Réception ou équipe non autorisée.");
      const byId = new Map(r.allocations.map((a) => [a.id, a]));
      let total = 0;
      for (const line of parsed.data.lines) {
        const a = byId.get(line.allocationId);
        if (!a || a.status !== "ACTIVE" || a.equipeId !== handoff.equipeId ||
          a.sparePart.pieceReferenceId !== r.pieceReferenceId || a.sparePart.etapeSparePart !== "RANGE")
          throw new DeclarationRejected("Allocation ou lot incohérent.");
        const pending = r.consumptionDeclarations.flatMap((d) => d.lines)
          .filter((l) => l.allocationId === a.id).reduce((n, l) => n + l.quantity, 0);
        if (line.quantity > getRemainingAllocatedQuantity(a) - pending)
          throw new DeclarationRejected("Quantité déjà consommée ou engagée.");
        total += line.quantity;
      }
      const otherPending = r.consumptionDeclarations.reduce((n, d) => n + d.quantity, 0);
      const releasePending = r.releaseRequests.reduce((n, d) => n + d.quantity, 0);
      if (!Number.isSafeInteger(total) || !Number.isSafeInteger(otherPending + releasePending) ||
        total > getRemainingReservedQuantity(r) - otherPending - releasePending)
        throw new DeclarationRejected("Solde de réservation insuffisant.");
      const declaration = await tx.pieceConsumptionDeclaration.create({ data: {
        reservationId: r.id, quantity: total, declaredById: actor.id,
        lines: { create: parsed.data.lines.map((l) => ({ allocationId: l.allocationId, quantity: l.quantity })) },
      }, select: { id: true, declaredAt: true } });
      return { success: true as const, data: declaration };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof DeclarationRejected) return { success: false as const, error: error.message };
    console.error("declarePieceConsumption:", error);
    return { success: false as const, error: "Déclaration impossible ou conflit concurrent." };
  }
}

export async function cancelPieceConsumption(input: unknown) {
  const actor = await getActiveRoleUser([UserRole.CHEFUSINE]);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  const parsed = cancelPieceConsumptionSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Annulation invalide." };
  try {
    return await prisma.$transaction(async (tx) => {
      const head = await tx.pieceConsumptionDeclaration.findUnique({ where: { id: parsed.data.declarationId },
        select: { reservation: { select: { ordreMontageId: true } } } });
      if (!head) throw new DeclarationRejected("Déclaration introuvable.");
      await lockOrderForRegularization(tx, head.reservation.ordreMontageId);
      const changed = await tx.pieceConsumptionDeclaration.updateMany({ where: {
        id: parsed.data.declarationId, status: "PENDING",
      }, data: { status: "CANCELLED", cancelledById: actor.id, cancelledAt: new Date(),
        cancellationReason: parsed.data.reason } });
      if (changed.count !== 1) throw new DeclarationRejected("Déclaration déjà traitée.");
      return { success: true as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof DeclarationRejected) return { success: false as const, error: error.message };
    console.error("cancelPieceConsumption:", error);
    return { success: false as const, error: "Annulation impossible ou conflit concurrent." };
  }
}

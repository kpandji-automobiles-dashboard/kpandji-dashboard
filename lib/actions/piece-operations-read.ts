"use server";

import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { getRemainingAllocatedQuantity, getRemainingReservedQuantity } from "@/lib/piece-quantity";

const allowed = [UserRole.CHEFUSINE, UserRole.MAGASINIER] as const;

/** Liste paginée pour le pilotage : les ordres annulés sont séparés des ordres normaux. */
export async function listPieceOrders(page = 1) {
  const actor = await getActiveRoleUser(allowed);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  if (!Number.isSafeInteger(page) || page < 1) return { success: false as const, error: "Page invalide." };
  try {
    const data = await prisma.$transaction(async (tx) => {
      const orders = await tx.ordreMontage.findMany({
        select: { id: true, ordreMontageFlag: true, createdAt: true,
          vinSnapshot: true, vehicleModelNameSnapshot: true,
          NumeroChassis: { select: { chassisNumber: true } },
          Voiture: { select: { VoitureModel: { select: { model: true } } } },
          pieceReservations: { select: { quantity: true, releasedQuantity: true, consumedQuantity: true,
            status: true, releaseRequests: { where: { status: "PENDING" }, select: { quantity: true } },
            consumptionDeclarations: { where: { status: "PENDING" }, select: { quantity: true } } } },
        }, orderBy: { createdAt: "desc" }, take: 50, skip: (page - 1) * 50,
      });
      return orders.map((order) => {
        const reservations = order.pieceReservations;
        const remaining = reservations.reduce((n, r) => n + getRemainingReservedQuantity(r), 0);
        return { id: order.id, status: order.ordreMontageFlag, createdAt: order.createdAt,
          vin: order.vinSnapshot ?? order.NumeroChassis.chassisNumber,
          vinIsSnapshot: order.vinSnapshot !== null,
          model: order.vehicleModelNameSnapshot ?? order.Voiture.VoitureModel?.model ?? null,
          modelIsSnapshot: order.vehicleModelNameSnapshot !== null,
          remaining, pendingReleases: reservations.flatMap((r) => r.releaseRequests)
            .reduce((n, r) => n + r.quantity, 0),
          pendingConsumption: reservations.flatMap((r) => r.consumptionDeclarations)
            .reduce((n, r) => n + r.quantity, 0),
          needsRegularization: order.ordreMontageFlag === "ANNULE" && remaining > 0 };
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { success: true as const, data: {
      normal: data.filter((o) => o.status !== "ANNULE"),
      cancelled: data.filter((o) => o.status === "ANNULE"), page } };
  } catch (error) {
    console.error("listPieceOrders:", error);
    return { success: false as const, error: "Consultation impossible." };
  }
}

/** Détails d'un ordre pour le CHEFUSINE et le MAGASINIER. Aucune donnée historique n'est devinée. */
export async function getPieceOrderDetails(orderId: string) {
  const actor = await getActiveRoleUser(allowed);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  if (typeof orderId !== "string" || !orderId.trim())
    return { success: false as const, error: "Ordre invalide." };
  try {
    const data = await prisma.$transaction(async (tx) => {
      const order = await tx.ordreMontage.findUnique({ where: { id: orderId }, select: {
        id: true, ordreMontageFlag: true, vinSnapshot: true, vehicleModelNameSnapshot: true,
        NumeroChassis: { select: { chassisNumber: true } },
        Voiture: { select: { VoitureModel: { select: { model: true } } } },
        partListVersion: { select: { version: true, partLines: { select: {
          quantity: true, pieceReference: { select: { id: true, partCode: true, name: true } },
        } } } },
      } });
      if (!order) return null;
      const reservations = await tx.pieceReservation.findMany({ where: { ordreMontageId: orderId },
        include: { pieceReference: { select: { id: true, partCode: true, name: true } },
          handoffs: { select: { id: true, equipeId: true, quantity: true, status: true,
            deliveredAt: true, receivedAt: true, deliveredById: true, receivedById: true } },
          allocations: { include: { sparePart: { select: { id: true, partCode: true,
            quantity: true, storageId: true, Storage: { select: { storageNumber: true,
              porte_Number: true, rayon: true, etage: true, caseNumber: true } } } } } },
          releaseRequests: { include: { requestedBy: { select: { id: true, firstName: true, lastName: true } },
            executedBy: { select: { id: true, firstName: true, lastName: true } },
            cancelledBy: { select: { id: true, firstName: true, lastName: true } } },
            orderBy: { requestedAt: "desc" } },
          consumptionDeclarations: { include: { lines: true,
            declaredBy: { select: { id: true, firstName: true, lastName: true } },
            validatedBy: { select: { id: true, firstName: true, lastName: true } },
            cancelledBy: { select: { id: true, firstName: true, lastName: true } } },
            orderBy: { declaredAt: "desc" } },
          movements: { include: { actor: { select: { id: true, firstName: true, lastName: true } },
            allocations: true }, orderBy: { occurredAt: "desc" } },
        }, orderBy: { createdAt: "desc" } });
      return { order: { id: order.id, status: order.ordreMontageFlag,
          vin: order.vinSnapshot ?? order.NumeroChassis.chassisNumber,
          vinIsSnapshot: order.vinSnapshot !== null,
          model: order.vehicleModelNameSnapshot ?? order.Voiture.VoitureModel?.model ?? null,
          modelIsSnapshot: order.vehicleModelNameSnapshot !== null,
          composition: order.partListVersion },
        reservations: reservations.map((r) => {
          const remaining = getRemainingReservedQuantity(r);
          const pendingRelease = r.releaseRequests.filter((x) => x.status === "PENDING")
            .reduce((n, x) => n + x.quantity, 0);
          const pendingConsumption = r.consumptionDeclarations.filter((x) => x.status === "PENDING")
            .reduce((n, x) => n + x.quantity, 0);
          const activeAllocated = r.allocations.filter((a) => a.status === "ACTIVE")
            .reduce((n, a) => n + getRemainingAllocatedQuantity(a), 0);
          return { ...r, remaining, pendingRelease, pendingConsumption,
            engageable: Math.max(0, remaining - pendingRelease - pendingConsumption),
            unallocated: Math.max(0, remaining - activeAllocated),
            allocations: r.allocations.map((a) => {
              const pending = r.consumptionDeclarations.filter((d) => d.status === "PENDING")
                .flatMap((d) => d.lines).filter((l) => l.allocationId === a.id)
                .reduce((n, l) => n + l.quantity, 0);
              const allocationRemaining = getRemainingAllocatedQuantity(a);
              return { ...a, remaining: allocationRemaining, pendingConsumption: pending,
                releasable: a.status === "ACTIVE" ? Math.max(0, allocationRemaining - pending) : 0,
                hasHandoff: r.handoffs.some((h) => h.equipeId === a.equipeId) };
            }) };
        }) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (!data) return { success: false as const, error: "Ordre introuvable." };
    return { success: true as const, data };
  } catch (error) {
    console.error("getPieceOrderDetails:", error);
    return { success: false as const, error: "Consultation impossible." };
  }
}

/** Le chef d'équipe ne voit que les remises et déclarations de ses équipes. */
export async function getMyTeamPieceDetails(orderId: string) {
  const actor = await getActiveRoleUser([UserRole.CHEFEQUIPE]);
  if (!actor) return { success: false as const, error: "Accès refusé." };
  if (typeof orderId !== "string" || !orderId.trim())
    return { success: false as const, error: "Ordre invalide." };
  try {
    const data = await prisma.$transaction(async (tx) => {
      const teams = await tx.equipe.findMany({ where: { chefUserId: actor.id, ordreMontageId: orderId },
        select: { id: true, ordreMontageId: true } });
      if (!teams.length) return null;
      const order = await tx.ordreMontage.findUnique({ where: { id: orderId }, select: {
        id: true, ordreMontageFlag: true, vinSnapshot: true, vehicleModelNameSnapshot: true,
        NumeroChassis: { select: { chassisNumber: true } },
        Voiture: { select: { VoitureModel: { select: { model: true } } } },
      } });
      if (!order) return null;
      const teamIds = teams.map((t) => t.id);
      const handoffs = await tx.pieceHandoff.findMany({ where: { equipeId: { in: teamIds },
        reservation: { ordreMontageId: orderId } }, include: {
        reservation: { select: { id: true, pieceReference: { select: { id: true, partCode: true, name: true } } } },
      } });
      const allocations = await tx.pieceReservationAllocation.findMany({ where: {
        equipeId: { in: teamIds }, reservation: { ordreMontageId: orderId },
      }, include: { sparePart: { select: { id: true, partCode: true, storageId: true } } } });
      const allocationIds = allocations.map((a) => a.id);
      const declarations = await tx.pieceConsumptionDeclaration.findMany({ where: {
        reservation: { ordreMontageId: orderId }, lines: { some: { allocationId: { in: allocationIds } } },
      }, include: { lines: { where: { allocationId: { in: allocationIds } } },
        declaredBy: { select: { id: true, firstName: true, lastName: true } },
        validatedBy: { select: { id: true, firstName: true, lastName: true } },
        cancelledBy: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: { declaredAt: "desc" } });
      const reservationIds = [...new Set(allocations.map((allocation) => allocation.reservationId))];
      const reservations = await tx.pieceReservation.findMany({ where: { id: { in: reservationIds }, ordreMontageId: orderId },
        select: { id: true, quantity: true, releasedQuantity: true, consumedQuantity: true,
          pieceReference: { select: { partCode: true, name: true } },
          releaseRequests: { where: { status: "PENDING" }, select: { quantity: true } },
          consumptionDeclarations: { where: { status: "PENDING" }, select: { quantity: true } } } });
      const limits = reservations.map((reservation) => {
        const pendingRelease = reservation.releaseRequests.reduce((sum, request) => sum + request.quantity, 0);
        const pendingConsumption = reservation.consumptionDeclarations.reduce((sum, declaration) => sum + declaration.quantity, 0);
        return { id: reservation.id, reference: reservation.pieceReference,
          remaining: getRemainingReservedQuantity(reservation), pendingRelease, pendingConsumption,
          engageable: Math.max(0, getRemainingReservedQuantity(reservation) - pendingRelease - pendingConsumption) };
      });
      return { order: { id: order.id, status: order.ordreMontageFlag,
        vin: order.vinSnapshot ?? order.NumeroChassis.chassisNumber,
        vinIsSnapshot: order.vinSnapshot !== null,
        model: order.vehicleModelNameSnapshot ?? order.Voiture.VoitureModel?.model ?? null,
        modelIsSnapshot: order.vehicleModelNameSnapshot !== null },
        teams, handoffs, reservations: limits,
        allocations: allocations.map((a) => {
          const pendingConsumption = declarations.filter((declaration) => declaration.status === "PENDING")
            .flatMap((declaration) => declaration.lines).filter((line) => line.allocationId === a.id)
            .reduce((sum, line) => sum + line.quantity, 0);
          const remaining = getRemainingAllocatedQuantity(a);
          return { ...a, remaining, pendingConsumption,
            declarable: a.status === "ACTIVE" ? Math.max(0, remaining - pendingConsumption) : 0 };
        }), declarations };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (!data) return { success: false as const, error: "Équipe introuvable ou accès refusé." };
    return { success: true as const, data };
  } catch (error) {
    console.error("getMyTeamPieceDetails:", error);
    return { success: false as const, error: "Consultation impossible." };
  }
}

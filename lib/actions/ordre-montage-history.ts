"use server";

import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveRoleUser } from "@/lib/require-active-role";
import { getRemainingReservedQuantity, getRemainingAllocatedQuantity } from "@/lib/piece-quantity";

async function loadOrders(ids?: string[], page = 1) {
  const orders = await prisma.ordreMontage.findMany({
    where: ids ? { id: { in: ids } } : { ordreMontageFlag: "ANNULE" },
    orderBy: [{ cancelledAt: "desc" }, { createdAt: "desc" }],
    ...(ids ? {} : { skip: (page - 1) * 50, take: 50 }),
    select: {
      id: true, ordreMontageFlag: true, commandeId: true, voitureId: true,
      numeroChassisId: true, vinSnapshot: true,
      vehicleModelIdSnapshot: true, vehicleModelNameSnapshot: true,
      partListVersion: { select: { id: true, version: true } },
      cancelledAt: true, cancellationReason: true,
      cancelledBy: { select: { id: true, firstName: true, lastName: true } },
      replacesOrdreMontageId: true,
      replacementOrdreMontage: { select: { id: true } },
      Montage: { select: { id: true, etapeMontage: true } },
      NumeroChassis: { select: { chassisFlag: true, currentOrdreMontageId: true } },
      pieceReservations: { select: {
        id: true, quantity: true, releasedQuantity: true, consumedQuantity: true, status: true,
        pieceReference: { select: { id: true, partCode: true, name: true } },
        allocations: { select: { id: true, quantity: true, returnedQuantity: true,
          cancelledQuantity: true, consumedQuantity: true, status: true } },
        handoffs: { select: { id: true, status: true, quantity: true } },
      } },
    },
  });
  return orders.map((order) => {
    const reservations = order.pieceReservations.map((row) => ({
      ...row,
      remainingQuantity: getRemainingReservedQuantity(row),
      allocations: row.allocations.map((allocation) => ({
        ...allocation,
        remainingQuantity: allocation.status === "CANCELLED" ? 0 : getRemainingAllocatedQuantity(allocation),
      })),
    }));
    const remainingQuantity = reservations.reduce((sum, row) => sum + row.remainingQuantity, 0);
    const activeAllocations = reservations.reduce((sum, row) =>
      sum + row.allocations.filter((allocation) => allocation.status === "ACTIVE")
        .reduce((total, allocation) => total + allocation.remainingQuantity, 0), 0);
    return {
      id: order.id, status: order.ordreMontageFlag,
      commandeId: order.commandeId, voitureId: order.voitureId,
      montageIds: order.Montage.map((montage) => montage.id),
      vinSnapshot: order.vinSnapshot,
      vehicleModelIdSnapshot: order.vehicleModelIdSnapshot,
      vehicleModelNameSnapshot: order.vehicleModelNameSnapshot,
      partListVersion: order.partListVersion,
      cancelledAt: order.cancelledAt, cancellationReason: order.cancellationReason,
      cancelledBy: order.cancelledBy,
      replacesOrdreMontageId: order.replacesOrdreMontageId,
      replacementOrdreMontageId: order.replacementOrdreMontage?.id ?? null,
      vinStatus: order.NumeroChassis.chassisFlag,
      vinHolderOrderId: order.NumeroChassis.currentOrdreMontageId,
      canOfferReplacement: order.ordreMontageFlag === "ANNULE" && !order.replacementOrdreMontage &&
        !(order.NumeroChassis.chassisFlag === "OCCUPE" && order.NumeroChassis.currentOrdreMontageId === null),
      canOfferVinRelease: order.ordreMontageFlag === "ANNULE" &&
        order.NumeroChassis.chassisFlag === "OCCUPE" &&
        order.NumeroChassis.currentOrdreMontageId === order.id,
      regularization: {
        state: reservations.length === 0 ? "SANS_RESERVATION" :
          remainingQuantity === 0 && activeAllocations === 0 ? "COMPLETE" : "EN_ATTENTE",
        remainingQuantity, activeAllocatedQuantity: activeAllocations,
      },
      reservations,
    };
  });
}

export async function getCancelledOrders(page = 1) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE])))
    return { success: false as const, error: "Accès refusé." };
  if (!Number.isSafeInteger(page) || page < 1)
    return { success: false as const, error: "Page invalide." };
  try { return { success: true as const, data: await loadOrders(undefined, page) }; }
  catch (error) { console.error("getCancelledOrders:", error); return { success: false as const, error: "Historique indisponible." }; }
}

export async function getOrderReplacementChain(orderId: string) {
  if (!(await getActiveRoleUser([UserRole.CHEFUSINE])))
    return { success: false as const, error: "Accès refusé." };
  if (typeof orderId !== "string" || !orderId.trim())
    return { success: false as const, error: "Ordre invalide." };
  try {
    const visited = new Set<string>();
    let cursor: string | null = orderId;
    let root: string | null = null;
    while (cursor) {
      if (visited.has(cursor)) return { success: false as const, error: "Chaîne cyclique." };
      visited.add(cursor);
      const row: { replacesOrdreMontageId: string | null } | null =
        await prisma.ordreMontage.findUnique({ where: { id: cursor }, select: { replacesOrdreMontageId: true } });
      if (!row) return { success: false as const, error: "Historique incomplet." };
      root = cursor;
      cursor = row.replacesOrdreMontageId;
    }
    visited.clear();
    cursor = root;
    const ids: string[] = [];
    while (cursor) {
      if (visited.has(cursor)) return { success: false as const, error: "Chaîne cyclique." };
      visited.add(cursor); ids.push(cursor);
      const next: { id: string } | null = await prisma.ordreMontage.findFirst({
        where: { replacesOrdreMontageId: cursor }, select: { id: true },
      });
      cursor = next?.id ?? null;
    }
    const loaded = await loadOrders(ids);
    const byId = new Map(loaded.map((row) => [row.id, row]));
    return { success: true as const, data: ids.map((id) => byId.get(id)!) };
  } catch (error) {
    console.error("getOrderReplacementChain:", error);
    return { success: false as const, error: "Chaîne indisponible." };
  }
}

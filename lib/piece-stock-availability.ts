import { getRemainingReservedQuantity, getRemainingAllocatedQuantity,
  type ReservationQuantities, type AllocationQuantities } from "./piece-quantity";

export type StockAvailabilityInput = {
  stocks: { pieceReferenceId: string; quantity: number }[];
  reservations: (ReservationQuantities & { id: string; ordreMontageId: string; pieceReferenceId: string })[];
  allocations: (AllocationQuantities & { reservationId: string; pieceReferenceId: string; hasHandoff: boolean })[];
};
export type ReferenceAvailability = { pieceReferenceId: string; accountingStock: number;
  physicalAtStore: number; reservedRemaining: number; freeStock: number };
export type OrderReferenceAvailability = ReferenceAvailability & { required: number;
  consumedForOrder: number; reservedForOrder: number; reservedForOtherOrders: number;
  availableToCompleteOrder: number; missing: number };

const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
function sum(a: number, b: number) {
  if (!Number.isSafeInteger(a + b)) throw new Error("Quantité trop grande.");
  return a + b;
}

/** Les entrées contiennent toutes les réservations ACTIVE, même pour les ordres annulés. */
export function calculateStockAvailability(input: StockAvailabilityInput): ReferenceAvailability[] {
  const rows = new Map<string, ReferenceAvailability>();
  const reservationIds = new Set<string>();
  const reservationById = new Map(input.reservations.map((r) => [r.id, r]));
  const allocatedByReservation = new Map<string, number>();
  function row(id: string) {
    if (!id?.trim()) throw new Error("Référence invalide.");
    if (!rows.has(id)) rows.set(id, { pieceReferenceId: id, accountingStock: 0,
      physicalAtStore: 0, reservedRemaining: 0, freeStock: 0 });
    return rows.get(id)!;
  }
  for (const stock of input.stocks) {
    if (!valid(stock.quantity)) throw new Error("Stock invalide.");
    const item = row(stock.pieceReferenceId);
    item.accountingStock = sum(item.accountingStock, stock.quantity);
  }
  for (const reservation of input.reservations) {
    if (!reservation.id?.trim() || reservationIds.has(reservation.id) ||
      ![reservation.quantity, reservation.releasedQuantity, reservation.consumedQuantity].every(valid) ||
      reservation.releasedQuantity + reservation.consumedQuantity > reservation.quantity)
      throw new Error("Réservation invalide.");
    reservationIds.add(reservation.id);
    const item = row(reservation.pieceReferenceId);
    item.reservedRemaining = sum(item.reservedRemaining, getRemainingReservedQuantity(reservation));
  }
  for (const allocation of input.allocations) {
    if (!reservationIds.has(allocation.reservationId) ||
      ![allocation.quantity, allocation.cancelledQuantity, allocation.returnedQuantity, allocation.consumedQuantity].every(valid) ||
      allocation.cancelledQuantity + allocation.returnedQuantity + allocation.consumedQuantity > allocation.quantity)
      throw new Error("Allocation invalide.");
    const parent = reservationById.get(allocation.reservationId);
    if (!parent || parent.pieceReferenceId !== allocation.pieceReferenceId)
      throw new Error("Référence d'allocation incohérente.");
    const allocated = sum(allocatedByReservation.get(allocation.reservationId) ?? 0,
      getRemainingAllocatedQuantity(allocation));
    allocatedByReservation.set(allocation.reservationId, allocated);
    if (allocated > getRemainingReservedQuantity(parent))
      throw new Error("Allocation supérieure à la réservation restante.");
    const item = row(allocation.pieceReferenceId);
    if (allocation.hasHandoff) item.physicalAtStore -= getRemainingAllocatedQuantity(allocation);
  }
  for (const item of rows.values()) {
    item.physicalAtStore += item.accountingStock;
    item.freeStock = item.accountingStock - item.reservedRemaining;
    if (item.physicalAtStore < 0 || item.freeStock < 0) throw new Error("Stock incohérent.");
  }
  return [...rows.values()];
}

export function calculateOrderAvailability(input: StockAvailabilityInput, orderId: string,
  requirements: { pieceReferenceId: string; quantity: number }[],
  consumedHistory: { pieceReferenceId: string; quantity: number }[] = []): OrderReferenceAvailability[] {
  if (!orderId?.trim() || !requirements.length) throw new Error("Ordre ou composition absente.");
  const base = new Map(calculateStockAvailability(input).map((r) => [r.pieceReferenceId, r]));
  const seen = new Set<string>();
  return requirements.map(({ pieceReferenceId, quantity: required }) => {
    if (!pieceReferenceId?.trim() || !Number.isSafeInteger(required) || required <= 0 || seen.has(pieceReferenceId))
      throw new Error("Composition invalide.");
    seen.add(pieceReferenceId);
    const item = base.get(pieceReferenceId) ?? { pieceReferenceId, accountingStock: 0,
      physicalAtStore: 0, reservedRemaining: 0, freeStock: 0 };
    const own = input.reservations.filter((r) => r.ordreMontageId === orderId && r.pieceReferenceId === pieceReferenceId);
    const reservedForOrder = own.reduce((n, r) => sum(n, getRemainingReservedQuantity(r)), 0);
    const consumedForOrder = consumedHistory.reduce((n, r) => {
      if (!r.pieceReferenceId?.trim() || !valid(r.quantity)) throw new Error("Historique invalide.");
      return r.pieceReferenceId === pieceReferenceId ? sum(n, r.quantity) : n;
    }, 0);
    const reservedForOtherOrders = item.reservedRemaining - reservedForOrder;
    const availableToCompleteOrder = sum(item.freeStock, reservedForOrder);
    return { ...item, required, consumedForOrder, reservedForOrder, reservedForOtherOrders,
      availableToCompleteOrder, missing: Math.max(0, required - consumedForOrder - availableToCompleteOrder) };
  });
}

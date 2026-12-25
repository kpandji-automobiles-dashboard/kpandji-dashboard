import type { AllocationQuantities, ReservationQuantities } from "./piece-quantity";
import { getRemainingAllocatedQuantity, getRemainingReservedQuantity } from "./piece-quantity";

export function reservationStatus(row: ReservationQuantities) {
  const remaining = getRemainingReservedQuantity(row);
  if (remaining < 0) throw new Error("Réservation incohérente.");
  if (remaining > 0) return "ACTIVE" as const;
  if (row.releasedQuantity === row.quantity) return "RELEASED" as const;
  if (row.consumedQuantity === row.quantity) return "CONSUMED" as const;
  return "REGULARIZED" as const;
}

export function allocationStatus(row: AllocationQuantities) {
  const remaining = getRemainingAllocatedQuantity(row);
  if (remaining < 0) throw new Error("Allocation incohérente.");
  if (remaining > 0) return "ACTIVE" as const;
  if (row.cancelledQuantity === row.quantity) return "CANCELLED" as const;
  if (row.returnedQuantity > 0 && row.consumedQuantity > 0) return "REGULARIZED" as const;
  if (row.returnedQuantity > 0) return "RETURNED" as const;
  if (row.consumedQuantity > 0) return "CONSUMED" as const;
  throw new Error("Statut d'allocation indéterminé.");
}

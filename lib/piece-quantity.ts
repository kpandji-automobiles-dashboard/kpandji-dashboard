export type ReservationQuantities = {
  quantity: number;
  releasedQuantity: number;
  consumedQuantity: number;
};

export type AllocationQuantities = {
  quantity: number;
  cancelledQuantity: number;
  returnedQuantity: number;
  consumedQuantity: number;
}

export function getRemainingReservedQuantity(
  reservation: ReservationQuantities,
): number {
  const currentReservedQuantity =
    reservation.quantity - (reservation.releasedQuantity + reservation.consumedQuantity);

  return currentReservedQuantity;
}

export  function getRemainingAllocatedQuantity(
  allocation: AllocationQuantities,
): number {
  const currentAllocatedQuantity =
    allocation.quantity - (allocation.cancelledQuantity + allocation.returnedQuantity + allocation.consumedQuantity);

  return currentAllocatedQuantity;
}


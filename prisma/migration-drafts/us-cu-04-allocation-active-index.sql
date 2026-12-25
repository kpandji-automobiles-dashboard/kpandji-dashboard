BEGIN;
DROP INDEX "PieceReservationAllocation_reservationId_sparePartId_key";
CREATE UNIQUE INDEX "PieceReservationAllocation_active_reservation_spare_part_key"
ON "PieceReservationAllocation" ("reservationId", "sparePartId")
WHERE "status" = 'ACTIVE';
COMMIT;

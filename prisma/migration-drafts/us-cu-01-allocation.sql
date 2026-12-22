-- Brouillon uniquement : ne pas appliquer avant synchronisation de l'historique Prisma.
CREATE TYPE "PieceReservationAllocationStatus" AS ENUM ('ACTIVE', 'RETURNED', 'CONSUMED');

CREATE TABLE
  "PieceReservationAllocation" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "equipeId" TEXT NOT NULL,
    "sparePartId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "PieceReservationAllocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PieceReservationAllocation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PieceReservationAllocation_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "PieceReservationAllocation_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "PieceReservation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PieceReservationAllocation_equipeId_fkey" FOREIGN KEY ("equipeId") REFERENCES "Equipe" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PieceReservationAllocation_sparePartId_fkey" FOREIGN KEY ("sparePartId") REFERENCES "SparePart" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
  );

CREATE UNIQUE INDEX "PieceReservationAllocation_reservationId_sparePartId_key" ON "PieceReservationAllocation" ("reservationId", "sparePartId");

CREATE INDEX "PieceReservationAllocation_sparePartId_idx" ON "PieceReservationAllocation" ("sparePartId");
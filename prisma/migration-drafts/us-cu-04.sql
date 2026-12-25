BEGIN;
-- Keep active uniqueness throughout the transition.
CREATE UNIQUE INDEX "PieceReservation_active_order_reference_key" ON "PieceReservation" ("ordreMontageId", "pieceReferenceId") WHERE "status" = 'ACTIVE';
-- CreateEnum
CREATE TYPE "PieceReleaseRequestStatus" AS ENUM ('PENDING', 'EXECUTED');

-- CreateEnum
CREATE TYPE "PieceConsumptionDeclarationStatus" AS ENUM ('PENDING', 'VALIDATED');

-- CreateEnum
CREATE TYPE "PieceReservationMovementType" AS ENUM ('RELEASE', 'CONSUME');

-- DropIndex
DROP INDEX "PieceReservation_ordreMontageId_pieceReferenceId_key";

-- CreateTable
CREATE TABLE "PieceReleaseRequest" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "PieceReleaseRequestStatus" NOT NULL DEFAULT 'PENDING',
    "executedById" TEXT,
    "executedAt" TIMESTAMP(3),

    CONSTRAINT "PieceReleaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceConsumptionDeclaration" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "declaredById" TEXT NOT NULL,
    "declaredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "PieceConsumptionDeclarationStatus" NOT NULL DEFAULT 'PENDING',
    "validatedById" TEXT,
    "validatedAt" TIMESTAMP(3),

    CONSTRAINT "PieceConsumptionDeclaration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceConsumptionDeclarationLine" (
    "id" TEXT NOT NULL,
    "declarationId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "PieceConsumptionDeclarationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceReservationMovement" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "type" "PieceReservationMovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,
    "releaseRequestId" TEXT,
    "consumptionDeclarationId" TEXT,

    CONSTRAINT "PieceReservationMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceReservationMovementAllocation" (
    "id" TEXT NOT NULL,
    "movementId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "PieceReservationMovementAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PieceReleaseRequest_reservationId_status_idx" ON "PieceReleaseRequest"("reservationId", "status");

-- CreateIndex
CREATE INDEX "PieceConsumptionDeclaration_reservationId_status_idx" ON "PieceConsumptionDeclaration"("reservationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PieceConsumptionDeclarationLine_declarationId_allocationId_key" ON "PieceConsumptionDeclarationLine"("declarationId", "allocationId");

-- CreateIndex
CREATE UNIQUE INDEX "PieceReservationMovement_releaseRequestId_key" ON "PieceReservationMovement"("releaseRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "PieceReservationMovement_consumptionDeclarationId_key" ON "PieceReservationMovement"("consumptionDeclarationId");

-- CreateIndex
CREATE INDEX "PieceReservationMovement_reservationId_occurredAt_idx" ON "PieceReservationMovement"("reservationId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "PieceReservationMovementAllocation_movementId_allocationId_key" ON "PieceReservationMovementAllocation"("movementId", "allocationId");

-- CreateIndex
CREATE INDEX "PieceReservation_ordreMontageId_pieceReferenceId_idx" ON "PieceReservation"("ordreMontageId", "pieceReferenceId");

-- AddForeignKey
ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "PieceReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_executedById_fkey" FOREIGN KEY ("executedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "PieceReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_declaredById_fkey" FOREIGN KEY ("declaredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_validatedById_fkey" FOREIGN KEY ("validatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConsumptionDeclarationLine" ADD CONSTRAINT "PieceConsumptionDeclarationLine_declarationId_fkey" FOREIGN KEY ("declarationId") REFERENCES "PieceConsumptionDeclaration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConsumptionDeclarationLine" ADD CONSTRAINT "PieceConsumptionDeclarationLine_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "PieceReservationAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReservationMovement" ADD CONSTRAINT "PieceReservationMovement_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "PieceReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReservationMovement" ADD CONSTRAINT "PieceReservationMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReservationMovement" ADD CONSTRAINT "PieceReservationMovement_releaseRequestId_fkey" FOREIGN KEY ("releaseRequestId") REFERENCES "PieceReleaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReservationMovement" ADD CONSTRAINT "PieceReservationMovement_consumptionDeclarationId_fkey" FOREIGN KEY ("consumptionDeclarationId") REFERENCES "PieceConsumptionDeclaration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReservationMovementAllocation" ADD CONSTRAINT "PieceReservationMovementAllocation_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "PieceReservationMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceReservationMovementAllocation" ADD CONSTRAINT "PieceReservationMovementAllocation_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "PieceReservationAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_status_consistency" CHECK (("status" = 'PENDING' AND "executedById" IS NULL AND "executedAt" IS NULL) OR ("status" = 'EXECUTED' AND "executedById" IS NOT NULL AND "executedAt" IS NOT NULL));
ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_reason_nonblank" CHECK ("reason" ~ '[^[:space:]]');
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_status_consistency" CHECK (("status" = 'PENDING' AND "validatedById" IS NULL AND "validatedAt" IS NULL) OR ("status" = 'VALIDATED' AND "validatedById" IS NOT NULL AND "validatedAt" IS NOT NULL));
ALTER TABLE "PieceConsumptionDeclarationLine" ADD CONSTRAINT "PieceConsumptionDeclarationLine_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "PieceReservationMovement" ADD CONSTRAINT "PieceReservationMovement_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "PieceReservationMovement" ADD CONSTRAINT "PieceReservationMovement_source_consistency" CHECK (("type" = 'RELEASE' AND "consumptionDeclarationId" IS NULL AND ("releaseRequestId" IS NOT NULL OR ("reason" IS NOT NULL AND "reason" ~ '[^[:space:]]'))) OR ("type" = 'CONSUME' AND "releaseRequestId" IS NULL AND "consumptionDeclarationId" IS NOT NULL));
ALTER TABLE "PieceReservationMovementAllocation" ADD CONSTRAINT "PieceReservationMovementAllocation_quantity_positive" CHECK ("quantity" > 0);
COMMIT;


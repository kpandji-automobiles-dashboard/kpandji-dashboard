-- Local supplement to us-cu-04.sql. Do not replay the original script.
-- Enum additions must commit before their values can be used by CHECK constraints.
BEGIN;
ALTER TYPE "PieceReleaseRequestStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE "PieceConsumptionDeclarationStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
COMMIT;

BEGIN;
ALTER TABLE "PieceReservationAllocation" ADD COLUMN "cancelledQuantity" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PieceReleaseRequest" ADD COLUMN "cancelledById" TEXT,
  ADD COLUMN "cancelledAt" TIMESTAMP(3), ADD COLUMN "cancellationReason" TEXT;
ALTER TABLE "PieceConsumptionDeclaration" ADD COLUMN "cancelledById" TEXT,
  ADD COLUMN "cancelledAt" TIMESTAMP(3), ADD COLUMN "cancellationReason" TEXT;

-- Historical CANCELLED allocations had no physical return or consumption.
UPDATE "PieceReservationAllocation" SET "cancelledQuantity" = "quantity"
WHERE "status" = 'CANCELLED' AND "returnedQuantity" = 0 AND "consumedQuantity" = 0;

ALTER TABLE "PieceReservationAllocation" DROP CONSTRAINT "PieceReservationAllocation_regularized_quantities_check";
ALTER TABLE "PieceReservationAllocation" ADD CONSTRAINT "PieceReservationAllocation_regularized_quantities_check"
CHECK ("cancelledQuantity" >= 0 AND "returnedQuantity" >= 0 AND "consumedQuantity" >= 0
  AND ("cancelledQuantity"::bigint + "returnedQuantity"::bigint + "consumedQuantity"::bigint) <= "quantity"::bigint);

ALTER TABLE "PieceReservationAllocation" DROP CONSTRAINT "PieceReservationAllocation_status_consistency_check";
ALTER TABLE "PieceReservationAllocation" ADD CONSTRAINT "PieceReservationAllocation_status_consistency_check"
CHECK (
  ("status" = 'ACTIVE' AND ("cancelledQuantity"::bigint + "returnedQuantity"::bigint + "consumedQuantity"::bigint) < "quantity"::bigint)
  OR ("status" = 'CANCELLED' AND "cancelledQuantity" = "quantity" AND "returnedQuantity" = 0 AND "consumedQuantity" = 0)
  OR ("status" = 'RETURNED' AND "returnedQuantity" > 0 AND "consumedQuantity" = 0
      AND ("cancelledQuantity"::bigint + "returnedQuantity"::bigint) = "quantity"::bigint)
  OR ("status" = 'CONSUMED' AND "consumedQuantity" > 0 AND "returnedQuantity" = 0
      AND ("cancelledQuantity"::bigint + "consumedQuantity"::bigint) = "quantity"::bigint)
  OR ("status" = 'REGULARIZED' AND "returnedQuantity" > 0 AND "consumedQuantity" > 0
      AND ("cancelledQuantity"::bigint + "returnedQuantity"::bigint + "consumedQuantity"::bigint) = "quantity"::bigint)
);

ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_cancelledById_fkey"
  FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_cancelledById_fkey"
  FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PieceReleaseRequest" DROP CONSTRAINT "PieceReleaseRequest_status_consistency";
ALTER TABLE "PieceReleaseRequest" ADD CONSTRAINT "PieceReleaseRequest_status_consistency"
CHECK (
  ("status" = 'PENDING' AND "executedById" IS NULL AND "executedAt" IS NULL
    AND "cancelledById" IS NULL AND "cancelledAt" IS NULL AND "cancellationReason" IS NULL)
  OR ("status" = 'EXECUTED' AND "executedById" IS NOT NULL AND "executedAt" IS NOT NULL
    AND "cancelledById" IS NULL AND "cancelledAt" IS NULL AND "cancellationReason" IS NULL)
  OR ("status" = 'CANCELLED' AND "executedById" IS NULL AND "executedAt" IS NULL
    AND "cancelledById" IS NOT NULL AND "cancelledAt" IS NOT NULL
    AND "cancellationReason" IS NOT NULL AND "cancellationReason" ~ '[^[:space:]]')
);
ALTER TABLE "PieceConsumptionDeclaration" DROP CONSTRAINT "PieceConsumptionDeclaration_status_consistency";
ALTER TABLE "PieceConsumptionDeclaration" ADD CONSTRAINT "PieceConsumptionDeclaration_status_consistency"
CHECK (
  ("status" = 'PENDING' AND "validatedById" IS NULL AND "validatedAt" IS NULL
    AND "cancelledById" IS NULL AND "cancelledAt" IS NULL AND "cancellationReason" IS NULL)
  OR ("status" = 'VALIDATED' AND "validatedById" IS NOT NULL AND "validatedAt" IS NOT NULL
    AND "cancelledById" IS NULL AND "cancelledAt" IS NULL AND "cancellationReason" IS NULL)
  OR ("status" = 'CANCELLED' AND "validatedById" IS NULL AND "validatedAt" IS NULL
    AND "cancelledById" IS NOT NULL AND "cancelledAt" IS NOT NULL
    AND "cancellationReason" IS NOT NULL AND "cancellationReason" ~ '[^[:space:]]')
);
COMMIT;

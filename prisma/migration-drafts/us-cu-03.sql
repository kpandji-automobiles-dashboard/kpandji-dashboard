BEGIN;

-- Les anciennes réservations RELEASED sont considérées entièrement libérées.
UPDATE "PieceReservation"
SET "releasedQuantity" = "quantity"
WHERE "status" = 'RELEASED';

-- Les anciennes réservations CONSUMED sont considérées entièrement consommées.
UPDATE "PieceReservation"
SET "consumedQuantity" = "quantity"
WHERE "status" = 'CONSUMED';

-- Les anciennes allocations RETURNED sont considérées entièrement retournées.
UPDATE "PieceReservationAllocation"
SET "returnedQuantity" = "quantity"
WHERE "status" = 'RETURNED';

-- Les anciennes allocations CONSUMED sont considérées entièrement consommées.
UPDATE "PieceReservationAllocation"
SET "consumedQuantity" = "quantity"
WHERE "status" = 'CONSUMED';

ALTER TABLE "PieceReservation"
ADD CONSTRAINT "PieceReservation_regularized_quantities_check"
CHECK (
  "releasedQuantity" >= 0
  AND "consumedQuantity" >= 0
  AND ("releasedQuantity"::bigint + "consumedQuantity"::bigint) <= "quantity"::bigint
);

ALTER TABLE "PieceReservationAllocation"
ADD CONSTRAINT "PieceReservationAllocation_regularized_quantities_check"
CHECK (
  "returnedQuantity" >= 0
  AND "consumedQuantity" >= 0
  AND ("returnedQuantity"::bigint + "consumedQuantity"::bigint) <= "quantity"::bigint
);

ALTER TABLE "PieceReservation"
ADD CONSTRAINT "PieceReservation_status_consistency_check"
CHECK (
  ("status" = 'ACTIVE' AND ("releasedQuantity"::bigint + "consumedQuantity"::bigint) < "quantity"::bigint)
  OR ("status" = 'RELEASED' AND "releasedQuantity" = "quantity" AND "consumedQuantity" = 0)
  OR ("status" = 'CONSUMED' AND "consumedQuantity" = "quantity" AND "releasedQuantity" = 0)
  OR ("status" = 'REGULARIZED' AND "releasedQuantity" > 0 AND "consumedQuantity" > 0
      AND ("releasedQuantity"::bigint + "consumedQuantity"::bigint) = "quantity"::bigint)
);

ALTER TABLE "PieceReservationAllocation"
ADD CONSTRAINT "PieceReservationAllocation_status_consistency_check"
CHECK (
  ("status" = 'ACTIVE' AND ("returnedQuantity"::bigint + "consumedQuantity"::bigint) < "quantity"::bigint)
  OR ("status" = 'RETURNED' AND "returnedQuantity" = "quantity" AND "consumedQuantity" = 0)
  OR ("status" = 'CONSUMED' AND "consumedQuantity" = "quantity" AND "returnedQuantity" = 0)
  OR ("status" = 'REGULARIZED' AND "returnedQuantity" > 0 AND "consumedQuantity" > 0
      AND ("returnedQuantity"::bigint + "consumedQuantity"::bigint) = "quantity"::bigint)
  OR ("status" = 'CANCELLED' AND "returnedQuantity" = 0 AND "consumedQuantity" = 0)
);

ALTER TABLE "OrdreMontage"
ADD CONSTRAINT "OrdreMontage_cancellation_consistency_check"
CHECK (
  ("ordreMontageFlag" = 'ANNULE'
   AND "cancelledAt" IS NOT NULL
   AND "cancelledById" IS NOT NULL
   AND "cancellationReason" IS NOT NULL
   AND "cancellationReason" ~ '[^[:space:]]')
  OR ("ordreMontageFlag" <> 'ANNULE'
      AND "cancelledAt" IS NULL
      AND "cancelledById" IS NULL
      AND "cancellationReason" IS NULL)
);

ALTER TABLE "OrdreMontage"
ADD CONSTRAINT "OrdreMontage_no_self_replacement_check"
CHECK (
  "replacesOrdreMontageId" IS NULL OR "replacesOrdreMontageId" <> "id"
);

-- Snapshots historiques : valeurs déduites des informations disponibles aujourd'hui.
-- Elles ne prouvent pas les valeurs présentes à la date de création de l'ordre.
UPDATE "OrdreMontage" AS ordre
SET "vehicleModelIdSnapshot" = modele."id"
FROM "Voiture" AS voiture
JOIN "VoitureModel" AS modele ON modele."id" = voiture."voitureModelId"
WHERE ordre."voitureId" = voiture."id"
  AND ordre."vehicleModelIdSnapshot" IS NULL
  AND ordre."vehicleModelNameSnapshot" IS NULL;

UPDATE "OrdreMontage" AS ordre
SET "vehicleModelNameSnapshot" = modele."model"
FROM "Voiture" AS voiture
JOIN "VoitureModel" AS modele ON modele."id" = voiture."voitureModelId"
WHERE ordre."voitureId" = voiture."id"
  AND ordre."vehicleModelNameSnapshot" IS NULL
  AND (ordre."vehicleModelIdSnapshot" IS NULL
       OR ordre."vehicleModelIdSnapshot" = modele."id");

UPDATE "OrdreMontage" AS ordre
SET "vinSnapshot" = chassis."chassisNumber"
FROM "NumeroChassis" AS chassis
WHERE ordre."numeroChassisId" = chassis."id"
  AND ordre."vinSnapshot" IS NULL;

COMMIT;

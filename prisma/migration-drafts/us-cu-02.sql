BEGIN;

-- US-CU-02 : empêcher plusieurs ordres de montage
-- non annulés pour un même numéro de châssis.

-- Ajouter les informations de transmission.

ALTER TABLE "OrdreMontage"
ADD COLUMN "transmittedById" TEXT,
ADD COLUMN "transmittedAt" TIMESTAMP(3);

-- Associer chaque ordre transmis à son émetteur.

ALTER TABLE "OrdreMontage"
ADD CONSTRAINT "OrdreMontage_transmittedById_fkey"
FOREIGN KEY ("transmittedById")
REFERENCES "User" ("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

CREATE UNIQUE INDEX "OrdreMontage_active_numeroChassisId_key"
ON "OrdreMontage" ("numeroChassisId")
WHERE "ordreMontageFlag" IN (
    'CREER',
    'VALIDE',
    'EXECUTION',
    'VERIFICATION',
    'CORRECTION',
    'TERMINEE'
);

-- Empêcher plusieurs ordres de montage
-- non annulés pour un même véhicule.

CREATE UNIQUE INDEX "OrdreMontage_active_voitureId_key"
ON "OrdreMontage" ("voitureId")
WHERE "ordreMontageFlag" IN (
    'CREER',
    'VALIDE',
    'EXECUTION',
    'VERIFICATION',
    'CORRECTION',
    'TERMINEE'
);

COMMIT;
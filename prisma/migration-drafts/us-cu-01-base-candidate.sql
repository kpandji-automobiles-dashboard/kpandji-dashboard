-- CANDIDAT CONDITIONNEL, NON APPLICABLE SANS DIAGNOSTIC DE LA BASE.
-- Hypothèses : "User", "VoitureModel", "OrdreMontage", "Equipe", "SparePart" et
-- "Montage" existent ; les objets/colonnes ci-dessous n'existent pas encore.
-- Ne pas substituer ce fichier aux migrations historiques originales.
-- Ordre envisagé : ce fichier, us-cu-01.sql, us-cu-01-allocation.sql.

BEGIN;

CREATE TYPE "PieceReservationStatus" AS ENUM ('ACTIVE', 'RELEASED', 'CONSUMED');
CREATE TYPE "PieceHandoffStatus" AS ENUM ('EN_ATTENTE_RECEPTION', 'RECUE');

CREATE TABLE "PieceReference" (
  "id" TEXT NOT NULL,
  "partCode" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "PieceReference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PieceReference_partCode_key" ON "PieceReference" ("partCode");

CREATE TABLE "ModelPartListVersion" (
  "id" TEXT NOT NULL,
  "voitureModelId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  CONSTRAINT "ModelPartListVersion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ModelPartListVersion_version_positive" CHECK ("version" > 0),
  CONSTRAINT "ModelPartListVersion_voitureModelId_fkey" FOREIGN KEY ("voitureModelId") REFERENCES "VoitureModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ModelPartListVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ModelPartListVersion_voitureModelId_version_key" ON "ModelPartListVersion" ("voitureModelId", "version");

CREATE TABLE "ModelPartListLine" (
  "id" TEXT NOT NULL,
  "versionId" TEXT NOT NULL,
  "pieceReferenceId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  CONSTRAINT "ModelPartListLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ModelPartListLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ModelPartListVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ModelPartListLine_pieceReferenceId_fkey" FOREIGN KEY ("pieceReferenceId") REFERENCES "PieceReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ModelPartListLine_versionId_pieceReferenceId_key" ON "ModelPartListLine" ("versionId", "pieceReferenceId");

CREATE TABLE "PieceReservation" (
  "id" TEXT NOT NULL,
  "ordreMontageId" TEXT NOT NULL,
  "pieceReferenceId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "status" "PieceReservationStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PieceReservation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PieceReservation_quantity_positive" CHECK ("quantity" > 0),
  CONSTRAINT "PieceReservation_ordreMontageId_fkey" FOREIGN KEY ("ordreMontageId") REFERENCES "OrdreMontage"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PieceReservation_pieceReferenceId_fkey" FOREIGN KEY ("pieceReferenceId") REFERENCES "PieceReference"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PieceReservation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PieceReservation_ordreMontageId_pieceReferenceId_key" ON "PieceReservation" ("ordreMontageId", "pieceReferenceId");
CREATE INDEX "PieceReservation_pieceReferenceId_status_idx" ON "PieceReservation" ("pieceReferenceId", "status");

CREATE TABLE "PieceHandoff" (
  "id" TEXT NOT NULL,
  "reservationId" TEXT NOT NULL,
  "equipeId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "status" "PieceHandoffStatus" NOT NULL DEFAULT 'EN_ATTENTE_RECEPTION',
  "deliveredById" TEXT NOT NULL,
  "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "receivedById" TEXT,
  "receivedAt" TIMESTAMP(3),
  CONSTRAINT "PieceHandoff_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PieceHandoff_quantity_positive" CHECK ("quantity" > 0),
  CONSTRAINT "PieceHandoff_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "PieceReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PieceHandoff_equipeId_fkey" FOREIGN KEY ("equipeId") REFERENCES "Equipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PieceHandoff_deliveredById_fkey" FOREIGN KEY ("deliveredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PieceHandoff_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PieceHandoff_reservationId_key" ON "PieceHandoff" ("reservationId");
CREATE INDEX "PieceHandoff_reservationId_status_idx" ON "PieceHandoff" ("reservationId", "status");
CREATE INDEX "PieceHandoff_equipeId_status_idx" ON "PieceHandoff" ("equipeId", "status");

ALTER TABLE "SparePart" ADD COLUMN "pieceReferenceId" TEXT;
ALTER TABLE "SparePart" ADD CONSTRAINT "SparePart_pieceReferenceId_fkey" FOREIGN KEY ("pieceReferenceId") REFERENCES "PieceReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrdreMontage" ADD COLUMN "partListVersionId" TEXT;
ALTER TABLE "OrdreMontage" ADD CONSTRAINT "OrdreMontage_partListVersionId_fkey" FOREIGN KEY ("partListVersionId") REFERENCES "ModelPartListVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Equipe" ADD COLUMN "chefUserId" TEXT, ADD COLUMN "ordreMontageId" TEXT;
ALTER TABLE "Equipe" ADD CONSTRAINT "Equipe_chefUserId_fkey" FOREIGN KEY ("chefUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Equipe" ADD CONSTRAINT "Equipe_ordreMontageId_fkey" FOREIGN KEY ("ordreMontageId") REFERENCES "OrdreMontage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Montage" ADD COLUMN "ordreMontageId" TEXT;
ALTER TABLE "Montage" ADD CONSTRAINT "Montage_ordreMontageId_fkey" FOREIGN KEY ("ordreMontageId") REFERENCES "OrdreMontage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;

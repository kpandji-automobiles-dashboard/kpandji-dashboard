-- Complément à appliquer après les champs de l'US-CU-03, sur une base vérifiée.
-- Aucun ancien détenteur n'est déduit de l'historique des ordres annulés.
BEGIN;
ALTER TABLE "NumeroChassis"
  ADD COLUMN "currentOrdreMontageId" TEXT;
ALTER TABLE "NumeroChassis"
  ADD CONSTRAINT "NumeroChassis_currentOrdreMontageId_key" UNIQUE ("currentOrdreMontageId");
ALTER TABLE "NumeroChassis"
  ADD CONSTRAINT "NumeroChassis_currentOrdreMontageId_fkey"
  FOREIGN KEY ("currentOrdreMontageId") REFERENCES "OrdreMontage"("id")
  ON UPDATE CASCADE ON DELETE RESTRICT;
COMMIT;

-- Contraintes complementaires pour la base locale de test.
-- A executer uniquement apres prisma db push.
-- Ne constitue pas une migration officielle.

BEGIN;

-- 1. Contraintes sur les quantites et les versions

ALTER TABLE "PieceReservationAllocation"
ADD CONSTRAINT "PieceReservationAllocation_quantity_positive"
CHECK ("quantity" > 0);

ALTER TABLE "ModelPartListLine"
ADD CONSTRAINT "ModelPartListLine_quantity_positive_check"
CHECK ("quantity" > 0);

ALTER TABLE "ModelPartListVersion"
ADD CONSTRAINT "ModelPartListVersion_version_positive"
CHECK ("version" > 0);

ALTER TABLE "PieceReservation"
ADD CONSTRAINT "PieceReservation_quantity_positive"
CHECK ("quantity" > 0);

ALTER TABLE "PieceHandoff"
ADD CONSTRAINT "PieceHandoff_quantity_positive"
CHECK ("quantity" > 0);


-- 2. Coherence entre operation et quantite

ALTER TABLE "ModelPartListProposalLine"
ADD CONSTRAINT "ModelPartListProposalLine_operation_quantity_check"
CHECK (
    (
        "operation" IN ('AJOUT', 'MODIFICATION')
        AND "quantity" IS NOT NULL
        AND "quantity" > 0
    )
    OR (
        "operation" = 'RETRAIT'
        AND "quantity" IS NULL
    )
);


-- 3. Coherence des decisions sur les references

ALTER TABLE "PieceReferenceProposal"
ADD CONSTRAINT "PieceReferenceProposal_status_consistency_check"
CHECK (
    (
        "status" = 'EN_ATTENTE_VALIDATION'
        AND "decidedAt" IS NULL
        AND "decidedById" IS NULL
        AND "rejectionReason" IS NULL
        AND "pieceReferenceId" IS NULL
    )
    OR (
        "status" = 'ACCEPTEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "rejectionReason" IS NULL
        AND "pieceReferenceId" IS NOT NULL
    )
    OR (
        "status" = 'REFUSEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "pieceReferenceId" IS NULL
        AND "rejectionReason" IS NOT NULL
        AND "rejectionReason" ~ U&'[^[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    )
);


-- 4. Coherence des decisions sur les compositions

ALTER TABLE "ModelPartListProposal"
ADD CONSTRAINT "ModelPartListProposal_status_consistency_check"
CHECK (
    (
        "status" = 'EN_ATTENTE_VALIDATION'
        AND "decidedAt" IS NULL
        AND "decidedById" IS NULL
        AND "rejectionReason" IS NULL
    )
    OR (
        "status" = 'ACCEPTEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "rejectionReason" IS NULL
    )
    OR (
        "status" = 'REFUSEE'
        AND "decidedAt" IS NOT NULL
        AND "decidedById" IS NOT NULL
        AND "rejectionReason" IS NOT NULL
        AND "rejectionReason" ~ U&'[^[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    )
);


-- 5. Normalisation des codes de reference proposes

ALTER TABLE "PieceReferenceProposal"
ADD CONSTRAINT "PieceReferenceProposal_partCode_normalized_check"
CHECK (
    "partCode" ~ U&'[^[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    AND "partCode" !~ U&'^[[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
    AND "partCode" !~ U&'[[:space:]\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]$'
    AND "partCode" = UPPER("partCode")
);


-- 6. Une seule proposition en attente par code

CREATE UNIQUE INDEX "PieceReferenceProposal_pending_partCode_key"
ON "PieceReferenceProposal" ("partCode")
WHERE "status" = 'EN_ATTENTE_VALIDATION';

COMMIT;
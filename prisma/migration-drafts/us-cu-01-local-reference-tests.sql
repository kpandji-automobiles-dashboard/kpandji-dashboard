BEGIN;

-- Protection : execution uniquement sur la base locale
DO $$
BEGIN
    IF current_database() <> 'kpandji_local' THEN
        RAISE EXCEPTION 'Ce script est reserve a kpandji_local';
    END IF;
END;
$$;


-- =====================================================
-- T01 : Creation d'une proposition valide
-- =====================================================

INSERT INTO "PieceReferenceProposal" (
    "id",
    "partCode",
    "name",
    "submittedById"
)
VALUES (
    'test-proposal-01',
    'MOTEUR-001',
    'Moteur',
    'test-mag-01'
);

INSERT INTO "PieceReferenceProposalItem" (
    "proposalId",
    "sparePartId"
)
VALUES
    ('test-proposal-01', 'test-part-03'),
    ('test-proposal-01', 'test-part-04');

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "PieceReferenceProposal"
        WHERE "id" = 'test-proposal-01'
          AND "status" = 'EN_ATTENTE_VALIDATION'
    ) THEN
        RAISE EXCEPTION 'T01 ECHEC : proposition invalide';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "PieceReferenceProposalItem"
        WHERE "proposalId" = 'test-proposal-01'
    ) <> 2 THEN
        RAISE EXCEPTION 'T01 ECHEC : association incomplete';
    END IF;

    RAISE NOTICE 'T01 OK : proposition valide avec deux pieces';
END;
$$;


-- =====================================================
-- T02 : Refus d'une proposition en double
-- =====================================================

DO $$
DECLARE
    violated_constraint text;
BEGIN
    INSERT INTO "PieceReferenceProposal" (
        "id",
        "partCode",
        "name",
        "submittedById"
    )
    VALUES (
        'test-proposal-02',
        'MOTEUR-001',
        'Moteur',
        'test-mag-01'
    );

    RAISE EXCEPTION 'T02 ECHEC : doublon autorise';

EXCEPTION
    WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS
            violated_constraint = CONSTRAINT_NAME;

        IF violated_constraint IS DISTINCT FROM
            'PieceReferenceProposal_pending_partCode_key'
        THEN
            RAISE;
        END IF;

        RAISE NOTICE 'T02 OK : doublon refuse';
END;
$$;


-- =====================================================
-- T03 : Refus d'un code non normalise
-- =====================================================

DO $$
DECLARE
    violated_constraint text;
BEGIN
    INSERT INTO "PieceReferenceProposal" (
        "id",
        "partCode",
        "name",
        "submittedById"
    )
    VALUES (
        'test-proposal-03',
        'moteur-002',
        'Moteur',
        'test-mag-01'
    );

    RAISE EXCEPTION 'T03 ECHEC : code non normalise autorise';

EXCEPTION
    WHEN check_violation THEN
        GET STACKED DIAGNOSTICS
            violated_constraint = CONSTRAINT_NAME;

        IF violated_constraint IS DISTINCT FROM
            'PieceReferenceProposal_partCode_normalized_check'
        THEN
            RAISE;
        END IF;

        RAISE NOTICE 'T03 OK : code non normalise refuse';
END;
$$;

-- =====================================================
-- T04 : Refus d'un code vide ou compose d'espaces
-- =====================================================

DO $$
DECLARE
    tested_code text;
    violated_constraint text;
BEGIN
    FOREACH tested_code IN ARRAY ARRAY['', '   ']
    LOOP
        BEGIN
            INSERT INTO "PieceReferenceProposal" (
                "id",
                "partCode",
                "name",
                "submittedById"
            )
            VALUES (
                'test-proposal-04',
                tested_code,
                'Piece test',
                'test-mag-01'
            );

            RAISE EXCEPTION 'T04 ECHEC : code vide autorise';

        EXCEPTION
            WHEN check_violation THEN
                GET STACKED DIAGNOSTICS
                    violated_constraint = CONSTRAINT_NAME;

                IF violated_constraint IS DISTINCT FROM
                    'PieceReferenceProposal_partCode_normalized_check'
                THEN
                    RAISE;
                END IF;
        END;
    END LOOP;

    RAISE NOTICE 'T04 OK : codes vides et espaces refuses';
END;
$$;


-- =====================================================
-- T05 : Refus sans motif interdit
-- =====================================================

DO $$
DECLARE
    violated_constraint text;
BEGIN
    UPDATE "PieceReferenceProposal"
    SET
        "status" = 'REFUSEE',
        "decidedAt" = NOW(),
        "decidedById" = 'test-dev-01'
    WHERE "id" = 'test-proposal-01';

    RAISE EXCEPTION 'T05 ECHEC : refus sans motif autorise';

EXCEPTION
    WHEN check_violation THEN
        GET STACKED DIAGNOSTICS
            violated_constraint = CONSTRAINT_NAME;

        IF violated_constraint IS DISTINCT FROM
            'PieceReferenceProposal_status_consistency_check'
        THEN
            RAISE;
        END IF;

        RAISE NOTICE 'T05 OK : refus sans motif interdit';
END;
$$;


-- =====================================================
-- T06 : Acceptation sans reference officielle interdite
-- =====================================================

DO $$
DECLARE
    violated_constraint text;
BEGIN
    UPDATE "PieceReferenceProposal"
    SET
        "status" = 'ACCEPTEE',
        "decidedAt" = NOW(),
        "decidedById" = 'test-dev-01'
    WHERE "id" = 'test-proposal-01';

    RAISE EXCEPTION 'T06 ECHEC : acceptation sans reference';

EXCEPTION
    WHEN check_violation THEN
        GET STACKED DIAGNOSTICS
            violated_constraint = CONSTRAINT_NAME;

        IF violated_constraint IS DISTINCT FROM
            'PieceReferenceProposal_status_consistency_check'
        THEN
            RAISE;
        END IF;

        RAISE NOTICE 'T06 OK : acceptation sans reference interdite';
END;
$$;


-- =====================================================
-- T07 : Nouvelle proposition apres un refus
-- =====================================================

UPDATE "PieceReferenceProposal"
SET
    "status" = 'REFUSEE',
    "decidedAt" = NOW(),
    "decidedById" = 'test-dev-01',
    "rejectionReason" = 'Nom de la piece a preciser'
WHERE "id" = 'test-proposal-01';

INSERT INTO "PieceReferenceProposal" (
    "id",
    "partCode",
    "name",
    "submittedById"
)
VALUES (
    'test-proposal-07',
    'MOTEUR-001',
    'Moteur corrige',
    'test-mag-01'
);

INSERT INTO "PieceReferenceProposalItem" (
    "proposalId",
    "sparePartId"
)
VALUES
    ('test-proposal-07', 'test-part-03'),
    ('test-proposal-07', 'test-part-04');

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "PieceReferenceProposal"
        WHERE "id" = 'test-proposal-01'
          AND "status" = 'REFUSEE'
          AND "rejectionReason" = 'Nom de la piece a preciser'
    ) THEN
        RAISE EXCEPTION 'T07 ECHEC : historique non conserve';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "PieceReferenceProposal"
        WHERE "id" = 'test-proposal-07'
          AND "status" = 'EN_ATTENTE_VALIDATION'
    ) THEN
        RAISE EXCEPTION 'T07 ECHEC : nouvelle proposition absente';
    END IF;

    RAISE NOTICE 'T07 OK : nouvelle proposition autorisee et historique conserve';
END;
$$;

-- =====================================================
-- T08 : Acceptation et association des pieces
-- =====================================================

INSERT INTO "PieceReference" (
    "id",
    "partCode",
    "name",
    "createdById",
    "updatedAt"
)
VALUES (
    'test-ref-moteur',
    'MOTEUR-001',
    'Moteur corrige',
    'test-dev-01',
    NOW()
);

UPDATE "SparePart"
SET
    "pieceReferenceId" = 'test-ref-moteur',
    "updatedAt" = NOW()
WHERE "id" IN (
    SELECT "sparePartId"
    FROM "PieceReferenceProposalItem"
    WHERE "proposalId" = 'test-proposal-07'
)
AND "pieceReferenceId" IS NULL;

UPDATE "PieceReferenceProposal"
SET
    "status" = 'ACCEPTEE',
    "decidedAt" = NOW(),
    "decidedById" = 'test-dev-01',
    "pieceReferenceId" = 'test-ref-moteur',
    "rejectionReason" = NULL
WHERE "id" = 'test-proposal-07'
AND "status" = 'EN_ATTENTE_VALIDATION';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "PieceReference"
        WHERE "id" = 'test-ref-moteur'
          AND "partCode" = 'MOTEUR-001'
          AND "createdById" = 'test-dev-01'
    ) THEN
        RAISE EXCEPTION 'T08 ECHEC : reference absente';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "SparePart"
        WHERE "id" IN ('test-part-03', 'test-part-04')
          AND "pieceReferenceId" = 'test-ref-moteur'
    ) <> 2 THEN
        RAISE EXCEPTION 'T08 ECHEC : association incomplete';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "SparePart"
        WHERE "pieceReferenceId" = 'test-ref-moteur'
    ) <> 2 THEN
        RAISE EXCEPTION 'T08 ECHEC : association non souhaitee';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "PieceReferenceProposal"
        WHERE "id" = 'test-proposal-07'
          AND "status" = 'ACCEPTEE'
          AND "pieceReferenceId" = 'test-ref-moteur'
          AND "decidedById" = 'test-dev-01'
          AND "decidedAt" IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'T08 ECHEC : decision incorrecte';
    END IF;

    RAISE NOTICE 'T08 OK : reference creee, pieces associees et decision enregistree';
END;
$$;


-- =====================================================
-- T09 : Conservation des quantites et des etapes
-- =====================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "SparePart"
        WHERE "id" = 'test-part-03'
          AND "quantity" = 4
          AND "etapeSparePart" = 'TRANSITE'
          AND "statusVerification" = 'EN_ATTENTE'
    ) THEN
        RAISE EXCEPTION 'T09 ECHEC : piece 03 modifiee';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "SparePart"
        WHERE "id" = 'test-part-04'
          AND "quantity" = 3
          AND "etapeSparePart" = 'TRANSITE'
          AND "statusVerification" = 'EN_ATTENTE'
    ) THEN
        RAISE EXCEPTION 'T09 ECHEC : piece 04 modifiee';
    END IF;

    RAISE NOTICE 'T09 OK : quantites, etapes et statuts preserves';
END;
$$;


-- Annulation de toutes les modifications des tests
ROLLBACK;
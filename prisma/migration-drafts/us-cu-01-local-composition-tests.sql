BEGIN;
DO $$ BEGIN
 IF current_database() <> 'kpandji_local' THEN RAISE EXCEPTION 'Base locale uniquement'; END IF;
END $$;

-- C01 : proposition valide
INSERT INTO "ModelPartListProposal" (id,"submittedById") VALUES ('test-comp-01','test-chef-01');
INSERT INTO "ModelPartListProposalTarget" (id,"proposalId","voitureModelId") VALUES ('test-target-01','test-comp-01','test-model-a');
INSERT INTO "ModelPartListProposalLine" (id,"targetId","pieceReferenceId",operation,quantity) VALUES
 ('test-cl-01','test-target-01','test-ref-01','AJOUT',2),
 ('test-cl-02','test-target-01','test-ref-02','AJOUT',1);
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "ModelPartListProposal" WHERE id='test-comp-01' AND status='EN_ATTENTE_VALIDATION') OR
 (SELECT count(*) FROM "ModelPartListProposalLine" WHERE "targetId"='test-target-01') <> 2 THEN RAISE EXCEPTION 'C01 ECHEC'; END IF;
 RAISE NOTICE 'C01 OK : proposition valide';
END $$;

-- C02-C04 : quantites incompatibles avec les operations
DO $$
DECLARE op "ModelPartListProposalOperation"; qty integer; c text;
BEGIN
 FOREACH op IN ARRAY ARRAY['AJOUT','MODIFICATION']::"ModelPartListProposalOperation"[] LOOP
  FOREACH qty IN ARRAY ARRAY[NULL::integer,0,-1] LOOP
   BEGIN
    INSERT INTO "ModelPartListProposalLine" (id,"targetId","pieceReferenceId",operation,quantity) VALUES ('test-cl-invalid','test-target-01','test-ref-03',op,qty);
    RAISE EXCEPTION 'Quantite invalide autorisee : %, %',op,qty;
   EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;
    IF c IS DISTINCT FROM 'ModelPartListProposalLine_operation_quantity_check' THEN RAISE; END IF;
   END;
  END LOOP;
  IF op='AJOUT' THEN RAISE NOTICE 'C02 OK : quantites AJOUT invalides refusees';
  ELSE RAISE NOTICE 'C03 OK : quantites MODIFICATION invalides refusees'; END IF;
 END LOOP;
 BEGIN
  INSERT INTO "ModelPartListProposalLine" (id,"targetId","pieceReferenceId",operation,quantity) VALUES ('test-cl-invalid','test-target-01','test-ref-03','RETRAIT',1);
  RAISE EXCEPTION 'C04 ECHEC : retrait avec quantite autorise';
 EXCEPTION WHEN check_violation THEN
  GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;
  IF c IS DISTINCT FROM 'ModelPartListProposalLine_operation_quantity_check' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'C04 OK : retrait avec quantite refuse';
END $$;

-- C05 : reference dupliquee
DO $$ DECLARE c text; BEGIN
 INSERT INTO "ModelPartListProposalLine" (id,"targetId","pieceReferenceId",operation,quantity) VALUES ('test-cl-dup','test-target-01','test-ref-01','AJOUT',3);
 RAISE EXCEPTION 'C05 ECHEC';

 EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;

    IF c IS DISTINCT FROM
        'ModelPartListProposalLine_targetId_pieceReferenceId_key'
    THEN
        RAISE;
    END IF;

    RAISE NOTICE 'C05 OK : reference dupliquee refusee';
END $$;


-- =====================================================
-- C06 : Modele duplique dans une proposition
-- =====================================================

DO $$
DECLARE
    c text;
BEGIN
    INSERT INTO "ModelPartListProposalTarget" (
        "id",
        "proposalId",
        "voitureModelId"
    )
    SELECT
        'test-target-dup',
        "proposalId",
        "voitureModelId"
    FROM "ModelPartListProposalTarget"
    WHERE "id" = 'test-target-01';

    RAISE EXCEPTION 'C06 ECHEC : modele duplique autorise';

EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;

    IF c IS DISTINCT FROM
        'ModelPartListProposalTarget_proposalId_voitureModelId_key'
    THEN
        RAISE;
    END IF;

    RAISE NOTICE 'C06 OK : modele duplique refuse';
END $$;


-- =====================================================
-- C07 : Publication de la premiere composition
-- =====================================================

INSERT INTO "ModelPartListVersion" (
    "id",
    "voitureModelId",
    "version",
    "createdById"
)
VALUES (
    'test-version-01',
    'test-model-a',
    1,
    'test-dev-01'
);

INSERT INTO "ModelPartListLine" (
    "id",
    "versionId",
    "pieceReferenceId",
    "quantity"
)
VALUES
    ('test-v1-line-01', 'test-version-01', 'test-ref-01', 2),
    ('test-v1-line-02', 'test-version-01', 'test-ref-02', 1);

UPDATE "ModelPartListProposalTarget"
SET "publishedVersionId" = 'test-version-01'
WHERE "id" = 'test-target-01';

UPDATE "ModelPartListProposal"
SET
    "status" = 'ACCEPTEE',
    "decidedAt" = NOW(),
    "decidedById" = 'test-dev-01'
WHERE "id" = (
    SELECT "proposalId"
    FROM "ModelPartListProposalTarget"
    WHERE "id" = 'test-target-01'
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "ModelPartListVersion"
        WHERE "id" = 'test-version-01'
          AND "version" = 1
          AND "voitureModelId" = 'test-model-a'
    ) THEN
        RAISE EXCEPTION 'C07 ECHEC : version 1 absente';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "ModelPartListLine"
        WHERE "versionId" = 'test-version-01'
    ) <> 2 THEN
        RAISE EXCEPTION 'C07 ECHEC : composition incomplete';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "ModelPartListProposalTarget" t
        JOIN "ModelPartListProposal" p
            ON p."id" = t."proposalId"
        WHERE t."id" = 'test-target-01'
          AND t."publishedVersionId" = 'test-version-01'
          AND p."status" = 'ACCEPTEE'
    ) THEN
        RAISE EXCEPTION 'C07 ECHEC : publication non enregistree';
    END IF;

    RAISE NOTICE 'C07 OK : version 1 publiee';
END $$;


-- =====================================================
-- C08 : Publication de la version 2
-- =====================================================

INSERT INTO "ModelPartListProposal" (
    "id",
    "submittedById"
)
VALUES (
    'test-composition-v2',
    'test-chef-01'
);

INSERT INTO "ModelPartListProposalTarget" (
    "id",
    "proposalId",
    "voitureModelId",
    "baseVersionId"
)
VALUES (
    'test-target-v2',
    'test-composition-v2',
    'test-model-a',
    'test-version-01'
);

INSERT INTO "ModelPartListProposalLine" (
    "id",
    "targetId",
    "pieceReferenceId",
    "operation",
    "quantity"
)
VALUES
    (
        'test-change-01',
        'test-target-v2',
        'test-ref-01',
        'MODIFICATION',
        4
    ),
    (
        'test-change-02',
        'test-target-v2',
        'test-ref-03',
        'AJOUT',
        4
    );

INSERT INTO "ModelPartListVersion" (
    "id",
    "voitureModelId",
    "version",
    "createdById"
)
VALUES (
    'test-version-02',
    'test-model-a',
    2,
    'test-dev-01'
);

INSERT INTO "ModelPartListLine" (
    "id",
    "versionId",
    "pieceReferenceId",
    "quantity"
)
VALUES
    ('test-v2-line-01', 'test-version-02', 'test-ref-01', 4),
    ('test-v2-line-02', 'test-version-02', 'test-ref-02', 1),
    ('test-v2-line-03', 'test-version-02', 'test-ref-03', 4);

UPDATE "ModelPartListProposalTarget"
SET "publishedVersionId" = 'test-version-02'
WHERE "id" = 'test-target-v2';

UPDATE "ModelPartListProposal"
SET
    "status" = 'ACCEPTEE',
    "decidedAt" = NOW(),
    "decidedById" = 'test-dev-01'
WHERE "id" = 'test-composition-v2';

DO $$
BEGIN
    IF (
        SELECT COUNT(*)
        FROM "ModelPartListVersion"
        WHERE "voitureModelId" = 'test-model-a'
          AND "version" IN (1, 2)
    ) <> 2 THEN
        RAISE EXCEPTION 'C08 ECHEC : versions manquantes';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "ModelPartListLine"
        WHERE "versionId" = 'test-version-01'
    ) <> 2 THEN
        RAISE EXCEPTION 'C08 ECHEC : version 1 alteree';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "ModelPartListLine"
        WHERE "versionId" = 'test-version-01'
          AND (
              ("pieceReferenceId" = 'test-ref-01' AND "quantity" = 2)
              OR
              ("pieceReferenceId" = 'test-ref-02' AND "quantity" = 1)
          )
    ) <> 2 THEN
        RAISE EXCEPTION 'C08 ECHEC : ancienne composition modifiee';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "ModelPartListLine"
        WHERE "versionId" = 'test-version-02'
    ) <> 3 THEN
        RAISE EXCEPTION 'C08 ECHEC : version 2 incomplete';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM "ModelPartListLine"
        WHERE "versionId" = 'test-version-02'
          AND (
              ("pieceReferenceId" = 'test-ref-01' AND "quantity" = 4)
              OR
              ("pieceReferenceId" = 'test-ref-02' AND "quantity" = 1)
              OR
              ("pieceReferenceId" = 'test-ref-03' AND "quantity" = 4)
          )
    ) <> 3 THEN
        RAISE EXCEPTION 'C08 ECHEC : nouvelle composition incorrecte';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "ModelPartListProposalTarget" t
        JOIN "ModelPartListProposal" p
            ON p."id" = t."proposalId"
        WHERE t."id" = 'test-target-v2'
          AND t."baseVersionId" = 'test-version-01'
          AND t."publishedVersionId" = 'test-version-02'
          AND p."status" = 'ACCEPTEE'
    ) THEN
        RAISE EXCEPTION 'C08 ECHEC : publication incorrecte';
    END IF;

    RAISE NOTICE 'C08 OK : version 2 publiee et version 1 conservee';
END $$;


-- =====================================================
-- C09 : Refus sans motif interdit
-- =====================================================

INSERT INTO "ModelPartListProposal" (
    "id",
    "submittedById"
)
VALUES (
    'test-composition-refus',
    'test-chef-01'
);

DO $$
DECLARE
    c text;
BEGIN
    UPDATE "ModelPartListProposal"
    SET
        "status" = 'REFUSEE',
        "decidedAt" = NOW(),
        "decidedById" = 'test-dev-01'
    WHERE "id" = 'test-composition-refus';

    RAISE EXCEPTION 'C09 ECHEC : refus sans motif autorise';

EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS c = CONSTRAINT_NAME;

    IF c IS DISTINCT FROM
        'ModelPartListProposal_status_consistency_check'
    THEN
        RAISE;
    END IF;

    RAISE NOTICE 'C09 OK : refus sans motif interdit';
END $$;


-- Annulation de toutes les modifications
ROLLBACK;
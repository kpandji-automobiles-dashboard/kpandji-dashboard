-- Donnees fictives pour la validation locale US-CU-01.
-- Ne constitue pas une migration officielle.
BEGIN;

DO $$
BEGIN
    IF current_database() <> 'kpandji_local' THEN
        RAISE EXCEPTION 'Ce script est reserve a kpandji_local';
    END IF;
END;
$$;

-- 1. Utilisateurs fictifs (sans comptes Clerk reels)
INSERT INTO "User" ("id", "clerkId", "email", "firstName", "lastName", "role", "updatedAt", "isActive")
VALUES
    ('test-mag-01', 'local-mag-01', 'magasinier@example.test', 'Marc', 'Test', 'MAGASINIER', NOW(), true),
    ('test-chef-01', 'local-chef-01', 'chef@example.test', 'Paul', 'Test', 'CHEFUSINE', NOW(), true),
    ('test-dev-01', 'local-dev-01', 'dev@example.test', 'Thomas', 'Test', 'DEVELOPPEUR', NOW(), true);

-- 2. Modeles de vehicules
INSERT INTO "VoitureModel" ("id", "model", "updatedAt")
VALUES
    ('test-model-a', 'Modele Test A', NOW()),
    ('test-model-b', 'Modele Test B', NOW());

-- 3. References officielles
INSERT INTO "PieceReference" ("id", "partCode", "name", "createdById", "updatedAt")
VALUES
    ('test-ref-01', 'FREIN-001', 'Frein', 'test-dev-01', NOW()),
    ('test-ref-02', 'FILTRE-001', 'Filtre', 'test-dev-01', NOW()),
    ('test-ref-03', 'ROUE-001', 'Roue', 'test-dev-01', NOW());

-- 4. Conteneur
INSERT INTO "Conteneur" ("id", "conteneurNumber", "updatedAt")
VALUES ('test-container-01', 'TEST-CONT-001', NOW());

-- 5. Sous-caisse
INSERT INTO "Subcase" ("id", "subcaseNumber", "conteneurId", "updatedAt")
VALUES ('test-subcase-01', 'TEST-SC-001', 'test-container-01', NOW());

-- 6. Pieces physiques
INSERT INTO "SparePart" ("id", "partCode", "partName", "quantity", "pieceReferenceId", "subcaseId", "updatedAt", "etapeSparePart")
VALUES
    ('test-part-01', 'FREIN-001', 'Frein', 10, 'test-ref-01', 'test-subcase-01', NOW(), 'TRANSITE'),
    ('test-part-02', 'FILTRE-001', 'Filtre', 8, NULL, 'test-subcase-01', NOW(), 'TRANSITE'),
    ('test-part-03', 'MOTEUR-001', 'Moteur', 4, NULL, 'test-subcase-01', NOW(), 'TRANSITE'),
    ('test-part-04', 'MOTEUR-001', 'Moteur', 3, NULL, 'test-subcase-01', NOW(), 'TRANSITE'),
    ('test-part-05', 'CAPTEUR-001', 'Capteur', 6, NULL, 'test-subcase-01', NOW(), 'TRANSITE');

COMMIT;

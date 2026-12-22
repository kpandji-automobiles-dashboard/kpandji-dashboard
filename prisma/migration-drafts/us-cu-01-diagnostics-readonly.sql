-- Diagnostic futur, lecture seule. NE PAS EXECUTER pendant la preparation locale.
-- A lancer sur un environnement autorise avec psql ; aucune table n'est creee ou modifiee.
-- Les controles conditionnels sont ignores si la table ou la colonne manque.
-- UPPER(BTRIM(...)) est une approximation de JavaScript trim().toUpperCase().

-- 1. Inventaire structurel : lire ces resultats avant les diagnostics de donnees.
DO $history$
DECLARE item record;
BEGIN
  IF to_regclass('public."_prisma_migrations"') IS NULL THEN
    RAISE NOTICE 'Table _prisma_migrations absente.';
  ELSE
    FOR item IN EXECUTE 'SELECT migration_name, checksum, finished_at, rolled_back_at
      FROM public."_prisma_migrations" ORDER BY started_at' LOOP
      RAISE NOTICE 'Migration : %, empreinte : %, fin : %, annulation : %',
        item.migration_name, item.checksum, item.finished_at, item.rolled_back_at;
    END LOOP;
  END IF;
END
$history$;

SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('PieceReference','ModelPartListVersion','ModelPartListLine',
    'PieceReservation','PieceHandoff','PieceReservationAllocation',
    'PieceReferenceProposal','PieceReferenceProposalItem',
    'ModelPartListProposal','ModelPartListProposalTarget','ModelPartListProposalLine',
    'SparePart','OrdreMontage','Equipe','Montage')
ORDER BY table_name, ordinal_position;

SELECT t.typname AS enum_name, e.enumlabel AS value
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public' AND t.typname IN
  ('PieceReservationStatus','PieceHandoffStatus','PieceReservationAllocationStatus',
   'PieceReferenceProposalStatus','ModelPartListProposalStatus','ModelPartListProposalOperation')
ORDER BY t.typname, e.enumsortorder;

SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename IN
  ('PieceReference','ModelPartListVersion','ModelPartListLine','PieceReservation',
   'PieceHandoff','PieceReservationAllocation','PieceReferenceProposal',
   'ModelPartListProposal','ModelPartListProposalTarget','ModelPartListProposalLine')
ORDER BY tablename, indexname;

SELECT c.conrelid::regclass AS table_name, c.conname, c.contype,
       pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
WHERE n.nspname = 'public' AND c.conrelid::regclass::text ~
  'PieceReference|ModelPartList|PieceReservation|PieceHandoff|SparePart|OrdreMontage|Equipe'
ORDER BY 1, 2;

-- 2. Diagnostics de donnees : notices, uniquement lorsque les colonnes existent.
DO $diagnostics$
DECLARE
  item record;
  count_result bigint;
BEGIN
  IF to_regclass('public."PieceReference"') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='PieceReference' AND column_name='partCode'
  ) THEN
    FOR item IN EXECUTE 'SELECT UPPER(BTRIM("partCode")) AS code, COUNT(*) AS n
      FROM public."PieceReference" GROUP BY 1 HAVING COUNT(*) > 1' LOOP
      RAISE NOTICE 'Doublon de reference normalisee : %, % lignes', item.code, item.n;
    END LOOP;
    EXECUTE 'SELECT COUNT(*) FROM public."PieceReference"
      WHERE BTRIM("partCode") = '''' OR "partCode" <> UPPER(BTRIM("partCode"))'
      INTO count_result;
    RAISE NOTICE 'Codes officiels vides ou non normalises (approximation SQL) : %', count_result;
  END IF;

  IF to_regclass('public."SparePart"') IS NOT NULL AND (
    SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public'
    AND table_name='SparePart' AND column_name IN ('pieceReferenceId','etapeSparePart','partCode')
  ) = 3 THEN
  ) THEN
    EXECUTE 'SELECT COUNT(*) FROM public."SparePart" WHERE "pieceReferenceId" IS NULL'
      INTO count_result;
    RAISE NOTICE 'Pieces physiques non associees : %', count_result;
    EXECUTE 'SELECT COUNT(*) FROM public."SparePart" WHERE "pieceReferenceId" IS NULL AND "etapeSparePart"::text = ''RANGE'''
      INTO count_result;
    RAISE NOTICE 'Pieces rangees non associees : %', count_result;
    IF to_regclass('public."PieceReference"') IS NOT NULL AND EXISTS (
      SELECT 1 FROM information_schema.columns WHERE table_schema='public'
      AND table_name='PieceReference' AND column_name='partCode'
    ) THEN
      EXECUTE 'SELECT COUNT(*) FROM public."SparePart" s JOIN public."PieceReference" r
        ON r.id = s."pieceReferenceId"
        WHERE UPPER(BTRIM(s."partCode")) <> UPPER(BTRIM(r."partCode"))'
        INTO count_result;
      RAISE NOTICE 'Associations avec code discordant (approximation SQL) : %', count_result;
    END IF;
  END IF;

  IF to_regclass('public."ModelPartListLine"') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='ModelPartListLine' AND column_name='quantity'
  ) THEN
    EXECUTE 'SELECT COUNT(*) FROM public."ModelPartListLine" WHERE quantity <= 0'
      INTO count_result;
    RAISE NOTICE 'Quantites invalides en compositions officielles : %', count_result;
  END IF;
  IF to_regclass('public."PieceReservation"') IS NOT NULL AND (
    SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public'
    AND table_name='PieceReservation' AND column_name IN ('quantity','pieceReferenceId','status')
  ) = 3 THEN
    EXECUTE 'SELECT COUNT(*) FROM public."PieceReservation" WHERE quantity <= 0'
      INTO count_result;
    RAISE NOTICE 'Reservations avec quantite invalide : %', count_result;
    IF to_regclass('public."SparePart"') IS NOT NULL AND (
      SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public'
      AND table_name='SparePart' AND column_name IN ('pieceReferenceId','etapeSparePart','quantity')
    ) = 3 THEN
      FOR item IN EXECUTE 'SELECT r."pieceReferenceId" AS ref_id,
          SUM(r.quantity) AS reserved,
          COALESCE((SELECT SUM(s.quantity) FROM public."SparePart" s
            WHERE s."pieceReferenceId" = r."pieceReferenceId"
              AND s."etapeSparePart"::text = ''RANGE''), 0) AS stocked
        FROM public."PieceReservation" r WHERE r.status::text = ''ACTIVE''
        GROUP BY r."pieceReferenceId"
        HAVING SUM(r.quantity) > COALESCE((SELECT SUM(s.quantity) FROM public."SparePart" s
          WHERE s."pieceReferenceId" = r."pieceReferenceId"
            AND s."etapeSparePart"::text = ''RANGE''), 0)' LOOP
        RAISE NOTICE 'Reservations actives > stock RANGE pour reference % : % > %', item.ref_id, item.reserved, item.stocked;
      END LOOP;
    END IF;
  END IF;
  IF to_regclass('public."PieceReservationAllocation"') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='PieceReservationAllocation' AND column_name='quantity'
  ) THEN
    EXECUTE 'SELECT COUNT(*) FROM public."PieceReservationAllocation" WHERE quantity <= 0'
      INTO count_result;
    RAISE NOTICE 'Allocations avec quantite invalide : %', count_result;
  END IF;
  IF to_regclass('public."PieceReferenceProposal"') IS NOT NULL AND (
    SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public'
    AND table_name='PieceReferenceProposal' AND column_name IN ('partCode','status')
  ) = 2 THEN
    FOR item IN EXECUTE 'SELECT UPPER(BTRIM("partCode")) AS code, COUNT(*) AS n
      FROM public."PieceReferenceProposal"
      WHERE status::text = ''EN_ATTENTE_VALIDATION'' GROUP BY 1 HAVING COUNT(*) > 1' LOOP
      RAISE NOTICE 'Propositions en attente avec meme code normalise : %, % lignes', item.code, item.n;
    END LOOP;
  END IF;
END
$diagnostics$;

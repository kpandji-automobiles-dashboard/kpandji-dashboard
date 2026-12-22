# US-CU-01 — chaîne locale candidate (non applicable en l'état)

Cette note et les fichiers SQL du dossier sont des **brouillons**. Ils ne remplacent ni les
migrations historiques originales ni la vérification de `_prisma_migrations` sur un environnement
autorisé. Ne rien exécuter sur Neon à partir de cette seule note.

## Hypothèse de départ

Les tables historiques `User`, `VoitureModel`, `SparePart`, `OrdreMontage`, `Equipe` et `Montage`
existent, avec les clés `id` utilisées par le schéma Prisma. Les colonnes et objets US-CU-01 du
brouillon de base n'existent pas encore. Si cette hypothèse est fausse, **ne pas appliquer** le
brouillon : établir un différentiel ciblé après diagnostic.

L'historique local ne contient pas de migration créant `PieceReference`, `ModelPartListVersion`,
`ModelPartListLine`, `PieceReservation` ou `PieceHandoff`. Leur éventuelle existence sur Neon
reste inconnue. La migration `20261207120000_voiture_sav_or_validee` est présente localement mais
son état d'application réel reste à vérifier. Les trois autres migrations historiquement
signalées comme manquantes n'ont pas été retrouvées dans les références Git disponibles.

## Ordre candidat, uniquement après réconciliation de l'historique

1. Restaurer **les originaux vérifiés** des migrations historiques, si retrouvés ultérieurement.
   Ne jamais inventer leur contenu.
2. Vérifier les objets et colonnes avec `us-cu-01-diagnostics-readonly.sql` sur un environnement
   autorisé et analyser doublons, valeurs invalides et décalages de schéma.
3. Si les objets de base sont tous absents et l'hypothèse ci-dessus est confirmée, tester
   `us-cu-01-base-candidate.sql` sur une copie PostgreSQL isolée. Il crée les références, les
   versions, les lignes, les réservations et les remises, puis ajoute les relations vers les
   tables historiques. **Ne pas l'appliquer partiellement à une base où ces objets existent.**
4. Tester le brouillon existant `us-cu-01.sql` : audits des références, propositions, contraintes
   de décision, index et relations. Son `ModelPartListLine_quantity_positive_check` est `NOT VALID` :
   une validation séparée sur les données historiques sera nécessaire.
5. Tester `us-cu-01-allocation.sql` après la création des réservations. Il crée les allocations
   physiques et leur index d'unicité.
6. Comparer le résultat au schéma Prisma et aux contraintes complémentaires, puis préparer les
   véritables migrations versionnées. **Ne pas copier ces brouillons tels quels dans
   `prisma/migrations/` avant les tests et la réconciliation.**

## Points nécessitant une décision ou une preuve

- `PieceReference.partCode` est unique en SQL sur sa valeur brute. L'application compare
  `trim().toUpperCase()`. Les codes historiques pourraient entrer en collision après
  normalisation ; ne pas créer d'index fonctionnel supplémentaire sans diagnostic et validation
  de la politique Unicode.
- Le brouillon `us-cu-01.sql` emploie `UPPER()` et une **plage** `U+2000-U+200A` dans son
  expression de contrôle des espaces. Les règles JavaScript et PostgreSQL peuvent diverger.
  Tester explicitement espaces insécables, accents et cas particuliers sur PostgreSQL local.
- Le brouillon de base est un plan de création des objets absents de l'historique local, pas une
  reconstitution d'une ancienne migration.
- Le modèle Prisma ne représente pas toutes les contraintes `CHECK` ni l'index partiel du
  brouillon. Une base créée directement depuis le schéma Prisma peut servir aux tests
  fonctionnels, mais pas à valider ces contraintes SQL ou la chaîne historique.
- Les clés étrangères et contraintes `CHECK` peuvent échouer sur les données historiques.
  Les requêtes de diagnostic doivent être examinées avant toute application.

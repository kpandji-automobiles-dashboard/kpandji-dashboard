# KPANDJI — US-CU-04, transmission back-end V2

## A. Résumé exécutif

Branche `chefusine/work`. Au départ, le dépôt contenait le schéma et le SQL de 4.3 non commité, les schémas Zod et les premières lectures de disponibilité. Le rapport précédent `RAPPORT_US_CU_04_BACKEND.md` a été conservé. Cette intervention a intégré les décisions D04-08 à D04-11 au schéma et à la base **Docker locale** ; elle a ajouté les actions de libération, déclaration et validation de consommation, puis l'historisation de l'annulation automatique. Elle a commencé la sécurisation des transitions logistiques.

**État : développement avancé, back-end non clôturé.** 4.4.1 à 4.4.3 sont terminées au niveau du développement local ; 4.4.4 à 4.4.8 sont codées mais non vérifiées par tests métier en base ; 4.4.9 est partielle ; 4.4.10 n'a pas été commencée. **3 étapes validées sur 10 (30 % en validation),** la première étape à valider est 4.4.4. La compilation et les 59 tests purs ne prouvent pas que les nouvelles actions serveur fonctionnent avec Clerk et la base.

## B. Avancement par étape

| Étape | Statut | Réalisé | Reste |
| --- | --- | --- | --- |
| 4.4.1 | TERMINÉE par inspection | Schémas Zod stricts, répartition et annulation ajoutées, `lib/piece-reservation-validation.ts` | Tests de validation supplémentaires facultatifs |
| 4.4.2 | TERMINÉE au niveau code, non testée avec Clerk | C01–C04, stock, lots, composition et tests purs, `lib/piece-stock-availability.ts`, action associée | Essai authentifié local à la validation globale |
| 4.4.3 | TERMINÉE au niveau code | Verrou `lockOrderForRegularization`, Serializable pour les nouvelles écritures | Concurrence réelle à tester globalement |
| 4.4.4 | PARTIELLE | C05 et C06 dans `requestPieceRelease` | Test de demande réelle et refus avec rollback |
| 4.4.5 | PARTIELLE | `executePieceRelease` : répartition explicite, compteurs, statut, mouvement | Test en base de tous les chemins, surtout lots multiples |
| 4.4.6 | PARTIELLE | Déclaration CHEFEQUIPE et annulation CHEFUSINE | Test des liens équipe, remise et engagements |
| 4.4.7 | PARTIELLE | Validation atomique, stock comptable, allocations et mouvement | Test en base et concurrence interordres |
| 4.4.8 | PARTIELLE | Mouvement automatique, compteurs annulés et demandes obsolètes dans `cancelOrdreMontage` | Test d'annulation réelle, y compris réservation partielle |
| 4.4.9 | PARTIELLE | Route de rangement durcie, certains retours RANGE interdits | Audit et fermeture des autres écritures de `SparePart`, états et rôles |
| 4.4.10 | NON COMMENCÉE | La lecture de disponibilité existe depuis 4.4.2 | Lectures des demandes, déclarations, mouvements et régularisations |

Conformément à l'ordre demandé, le travail s'arrête ici avant 4.4.10 : 4.4.9 est incomplet.

## C. Corrections C01 à C06

| Correction | Modification, extrait essentiel | Vérification | État |
| --- | --- | --- | --- |
| C01 composition | `lib/actions/piece-stock-availability.ts` : `order.partListVersion?.voitureModelId !== order.Voiture.voitureModelId` provoque un refus | TypeScript | Codée |
| C02 allocations | `lib/piece-stock-availability.ts` : `allocated > getRemainingReservedQuantity(parent)` et contrôle de `pieceReferenceId` | Test « deux allocations dépassent la réservation » | Testée en pur |
| C03 filtre | `a.status === "ACTIVE"` dans la lecture | Inspection, TypeScript | Codée |
| C04 lot | `a.sparePart.etapeSparePart !== "RANGE"` provoque une erreur | Inspection, TypeScript | Codée |
| C05 engagements | `remaining - pendingReleases - pendingConsumption` dans `requestPieceRelease` | Inspection, TypeScript | Codée, test DB requis |
| C06 rollback | `throw new ReleaseRequestRejected(...)` après verrou, conversion en réponse après rollback | Inspection, TypeScript | Codée, test DB requis |

Les lignes exactes sont repérables par les noms de fonctions indiqués ; le rapport doit être lu avec le dépôt actuel, car les lignes peuvent changer.

## D et E. Décisions, modèles et SQL

**D04-08.** `PieceReservationAllocation.cancelledQuantity Int @default(0)` s'ajoute à `quantity`, `returnedQuantity` et `consumedQuantity`. Le helper `getRemainingAllocatedQuantity` calcule `quantity - cancelledQuantity - returnedQuantity - consumedQuantity`. Les statuts sont calculés dans `lib/piece-regularization-status.ts` : positif = ACTIVE ; entièrement annulé sans remise = CANCELLED ; terminal avec retour seul = RETURNED ; consommation seule = CONSUMED ; retour et consommation = REGULARIZED. Exemple : 10 allouées, 3 annulées, 7 consommées donnent CONSUMED sans inventer un retour.

**D04-09.** `executePieceReleaseSchema` contient `releaseRequestId`, `physicalAvailabilityConfirmed: true`, `unallocatedQuantity` et des lignes `{allocationId, quantity}` sans doublon. Le magasinier choisit les lots, le serveur exige que leur somme plus la part non allouée égale la demande. La présence d'une remise serveur détermine `returnedQuantity` ; sans remise, la ligne augmente `cancelledQuantity`. Exemple : libération de 6 = 2 non allouées + 4 provenant d'une allocation identifiée.

**D04-10.** `PieceReleaseRequestStatus.CANCELLED` et `cancelledById`, `cancelledAt`, `cancellationReason` conservent la demande initiale. Dans `cancelOrdreMontage`, les demandes PENDING de réservations automatiquement libérées deviennent CANCELLED. Les demandes des réservations déjà remises restent PENDING. Les statuts EXECUTED ne sont pas changés.

**D04-11.** `PieceConsumptionDeclarationStatus.CANCELLED` et les mêmes champs d'annulation permettent `cancelPieceConsumption` avec motif. Les actions de demande, déclaration, exécution et validation déduisent les engagements PENDING qui ne doivent pas être doublés. Exemple : 30 restantes, 20 déclarées PENDING, 5 demandées en libération PENDING : 5 encore engageables. Une déclaration annulée n'engage plus rien.

Modèles modifiés dans `prisma/schema.prisma` : `User` (relations inverses des annulations), `PieceReservationAllocation` (compteur), `PieceReleaseRequestStatus`, `PieceReleaseRequest` (statut/champs/auteur d'annulation), `PieceConsumptionDeclarationStatus`, `PieceConsumptionDeclaration` (même principe). Toutes les autres colonnes de ces modèles restent définies dans le schéma ; consulter leur définition complète dans ce fichier avant une nouvelle migration.

Script complémentaire : `prisma/migration-drafts/us-cu-04-complement.sql`. Il ajoute deux valeurs d'enum dans une première transaction, puis colonnes, clés étrangères et contraintes dans une seconde transaction. Les contraintes remplacées sont `PieceReservationAllocation_regularized_quantities_check`, `PieceReservationAllocation_status_consistency_check`, `PieceReleaseRequest_status_consistency` et `PieceConsumptionDeclaration_status_consistency`. Les sommes utilisent `::bigint` pour éviter le dépassement d'entiers. Le backfill des anciennes allocations CANCELLED renseigne `cancelledQuantity = quantity` seulement quand retour et consommation valent zéro. **Résultat local : `UPDATE 0`**, aucune ligne historique modifiée. Le SQL initial US04 n'a pas été rejoué.

Destination vérifiée avant application : conteneur `kpandji-postgres-local`, hôte `127.0.0.1:5433`, base `kpandji_local`, utilisateur `kpandji`. Après exécution, le catalogue contient `cancelledQuantity` et les trois contraintes de statut attendues. Aucun accès à Neon.

## F et G. Fichiers et contrats

| Fichier | Fonctions/effets |
| --- | --- |
| `prisma/schema.prisma`, `prisma/migration-drafts/us-cu-04-complement.sql` | Nouveaux statuts, champs, relations et contraintes |
| `lib/piece-quantity.ts`, `lib/piece-regularization-status.ts` | Reste d'allocation et statut terminal, fonctions pures |
| `lib/piece-reservation-validation.ts` | Entrées Zod strictes |
| `lib/piece-stock-availability.ts`, `lib/actions/piece-stock-availability.ts` | Calculs purs et lecture CHEFUSINE/MAGASINIER, RepeatableRead |
| `lib/actions/piece-release-request.ts` | `requestPieceRelease(input: unknown)` ; CHEFUSINE ; crée une demande PENDING seulement, Serializable |
| `lib/actions/piece-release-execution.ts` | `executePieceRelease(input: unknown)` ; MAGASINIER ; libère, met à jour demande et mouvement, Serializable |
| `lib/actions/piece-consumption-declaration.ts` | `declarePieceConsumption(input: unknown)` CHEFEQUIPE ; `cancelPieceConsumption(input: unknown)` CHEFUSINE ; déclaration ou annulation sans effet sur stock, Serializable |
| `lib/actions/piece-consumption-validation.ts` | `validatePieceConsumption(input: unknown)` CHEFUSINE ; diminue `SparePart.quantity` et écrit mouvement, Serializable |
| `lib/actions/ordre-montage.ts` | `cancelOrdreMontage` : compteur d'annulation, mouvement et demandes obsolètes dans la transaction existante |
| `lib/actions/piece-allocation.ts`, `lib/actions/piece-handoff.ts`, `lib/actions/ordre-montage-history.ts`, `lib/check-montage-readiness.ts` | Propagation du compteur annulé dans les calculs/lectures ; remise encore possible après annulation partielle |
| `app/api/spare-parts/route.ts`, `lib/actions/conteneur.ts`, `lib/actions/subcase.ts` | Première protection des transitions RANGE |
| `tests/piece-stock-availability.test.cjs`, `tests/piece-regularization-status.test.cjs` | Tests purs de calcul et statuts |

Contrats concrets :

- `await requestPieceRelease({reservationId:"r",quantity:2,reason:"Pièces à libérer"})` → `{success:true,data:{id,requestedAt}}` ou `{success:false,error}`. Refuse réservation inactive et engagements dépassés. Ne change pas le stock.
- `await executePieceRelease({releaseRequestId:"d",physicalAvailabilityConfirmed:true,unallocatedQuantity:1,allocations:[{allocationId:"a",quantity:1}]})` → `{success:true,movementId}` ou refus. Une demande doit être PENDING ; répartition et lots vérifiés dans la transaction. Stock comptable inchangé.
- `await declarePieceConsumption({reservationId:"r",lines:[{allocationId:"a",quantity:1}]})` → `{success:true,data:{id,declaredAt}}` ou refus. Exige équipe du chef connecté et remise RECUE. Stock inchangé.
- `await cancelPieceConsumption({declarationId:"d",reason:"Erreur de saisie"})` → `{success:true}` ou refus. Seule PENDING peut être annulée ; lignes initiales conservées.
- `await validatePieceConsumption({declarationId:"d"})` → `{success:true,movementId}` ou refus. Les quantités proviennent uniquement de la déclaration stockée. Mise à jour conditionnelle du lot, réservation, allocations, déclaration et mouvement dans une transaction Serializable.

Toutes ces fonctions utilisent `getActiveRoleUser`, donc la session Clerk et le rôle Prisma actif, jamais l'identité transmise par le navigateur. Les erreurs métier **après** `lockOrderForRegularization` sont lancées, ce qui annule l'écriture technique du verrou. Les erreurs inconnues sont journalisées et retournent un refus générique.

## H. Cycle des quantités

Réserver, allouer, remettre et déclarer ne diminuent pas `SparePart.quantity`. Avant remise, une libération allouée augmente `cancelledQuantity`. Après remise, elle exige confirmation physique et augmente `returnedQuantity`. Une consommation validée augmente `consumedQuantity` sur allocation et réservation, et diminue de la même quantité le stock du lot. La libération augmente `releasedQuantity` de réservation sans modifier `SparePart.quantity`. Les autres demandes et déclarations PENDING protègent leur quantité. Un ordre ANNULE peut toujours être régularisé ; les opérations normales restent protégées par `lockActiveOrder`.

Formules : `resteAllocation = quantity - cancelledQuantity - returnedQuantity - consumedQuantity`. `resteRéservation = quantity - releasedQuantity - consumedQuantity`. `stockLibre = stockComptable - réservationsActivesRestantes`. `physiqueAuMagasin = stockComptable - resteDesAllocationsRemises`. Exemple contrôlé : 100 comptables, 30 réservées, 20 remises → 80 physiques, 70 libres. Après consommation de 15 → 85 comptables, 15 réservées, 5 dehors → 80 physiques, 70 libres. Après retour/libération de 5 → 85 comptables, 10 réservées, 0 dehors → 85 physiques, 75 libres.

## I. Sécurité, limites et risques

Les nouvelles écritures sont atomiques et utilisent Serializable ; chaque action relit les données après le verrou de l'ordre. Des mises à jour conditionnelles empêchent les doubles traitements et les quantités négatives. Les contraintes SQL imposent la somme des compteurs et la cohérence des statuts. Les allocations sélectionnées doivent appartenir à la réservation, être RANGE et avoir la même référence. Une demande PENDING de consommation protège aussi ses lignes d'allocation.

**Limites importantes :** aucune nouvelle action n'a été exécutée avec une session Clerk ni avec des données réelles en base. Les cas de concurrence n'ont pas été exercés. L'audit 4.4.9 est incomplet : certaines anciennes actions logistiques peuvent encore faire évoluer une pièce depuis un état incompatible, et certains chemins n'ont pas leur autorisation réexaminée. La route de rangement exige maintenant `VERIFIER` et un emplacement existant ; cela doit être comparé au parcours logistique réel avant clôture. Les nouvelles lectures 4.4.10 manquent.

## J. Vérifications réellement exécutées

- `npx prisma validate` : code 0, schéma valide.
- `npx prisma generate` : code 0, client Prisma généré.
- `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit --incremental false` : dernier passage code 0. Un passage intermédiaire code 1 a révélé cinq usages de l'ancien type d'allocation ; ils ont été corrigés.
- `node --test tests/montage-readiness.test.cjs tests/check-montage-readiness.test.cjs tests/piece-reservation-policy.test.cjs tests/ordre-montage-validation.test.cjs tests/piece-stock-availability.test.cjs tests/piece-regularization-status.test.cjs` : code 0, **59 réussis, 0 échec**. Ce sont surtout des tests purs, non des tests authentifiés.
- `docker inspect`, `docker start`, `docker exec ... psql` : conteneur local vérifié puis démarré. Avant complément : 0 allocation et 0 demande de libération. `docker cp` et `docker exec ... psql -v ON_ERROR_STOP=1 -f /tmp/us-cu-04-complement.sql` : code 0, deux transactions COMMIT, `UPDATE 0`. Une première tentative de connexion a échoué car Docker était arrêté, puis une tentative pendant le démarrage PostgreSQL ; les deux ont été reprises après vérification.
- `git diff --check` : code 2 initial (fins de ligne de la route), corrigé ; dernier passage code 0 avec avertissements CRLF. Aucun test SQL métier avec fixtures n'a été exécuté.

## K. Critères d'acceptation

Schéma, compléments SQL, validations, calculs purs et statuts : satisfaits et vérifiés statiquement ; les calculs purs ont des tests. Actions de libération, déclaration et validation : satisfaites par lecture et compilation, **non validées fonctionnellement**. Atomicité et concurrence : implémentées par inspection, tests de concurrence non exécutés. Libération automatique : code présent, test métier manquant. Transitions logistiques : partiellement satisfaites. Lectures futures : non satisfaites. Clôture de l'US-CU-04 : non satisfaite.

## L. État Git

Branche `chefusine/work`. Les fichiers préexistants non commis sont préservés. Au contrôle avant ce rapport :

```text
 M app/api/spare-parts/route.ts
 M lib/actions/conteneur.ts
 M lib/actions/ordre-montage-history.ts
 M lib/actions/ordre-montage.ts
 M lib/actions/piece-allocation.ts
 M lib/actions/piece-handoff.ts
 M lib/actions/piece-reservation.ts
 M lib/actions/subcase.ts
 M lib/check-montage-readiness.ts
 M lib/piece-quantity.ts
 M lib/team-order-guard.ts
 M prisma/schema.prisma
?? RAPPORT_US_CU_04_BACKEND.md
?? lib/actions/piece-consumption-declaration.ts
?? lib/actions/piece-consumption-validation.ts
?? lib/actions/piece-release-execution.ts
?? lib/actions/piece-release-request.ts
?? lib/actions/piece-stock-availability.ts
?? lib/piece-regularization-status.ts
?? lib/piece-reservation-validation.ts
?? lib/piece-stock-availability.ts
?? prisma/migration-drafts/us-cu-04-complement.sql
?? prisma/migration-drafts/us-cu-04.sql
?? tests/piece-regularization-status.test.cjs
?? tests/piece-stock-availability.test.cjs
```

Le présent rapport V2 s'ajoute aux fichiers non suivis. `git diff --stat` avant rapport ne liste que les fichiers suivis ; il ne mesure donc pas le travail ajouté sous forme de nouveaux fichiers. Aucun commit ni push. Aucun fichier `.env` modifié. Aucune base distante connectée ou modifiée.

## M et N. Décisions et reprise

Décisions techniques : utiliser deux transactions SQL parce que PostgreSQL exige un commit après ajout des valeurs d'enum ; lever des erreurs métier après verrou afin de garantir le rollback ; conserver les opérations de stock comptable seulement dans la validation de consommation ; distinguer les lots libérés sur l'entrée du magasinier, mais qualifier avant/après remise depuis les données serveur ; conserver le chemin historique de libération automatique sans créer de demande fictive.

**Reprise immédiate : étape 4.4.9.** Ouvrir `app/api/spare-parts/route.ts`, `lib/actions/conteneur.ts`, `lib/actions/subcase.ts` et rechercher tous les `sparePart.update/updateMany` ainsi que les écritures de `etapeSparePart`, `quantity`, `pieceReferenceId`. Identifier le rôle attendu et la transition précédente exacte pour chaque chemin, puis fermer les retours depuis RANGE et les rangements prématurés sans casser le parcours logistique. Tester ensuite les nouvelles actions en base Docker locale avec des comptes adaptés, puis effectuer 4.4.10. Ne pas commencer le front-end avant cette clôture.

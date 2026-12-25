# KPANDJI — US-CU-04, transmission back-end V3

## A. Résumé exécutif

Projet `C:/Users/Emile/Desktop/kpandji-dashboard`, branche `chefusine/work`. Les rapports V1 et V2 et tous les changements non commis étaient présents au départ et ont été conservés. Cette intervention a corrigé C07 à C11, remplacé localement l'unicité globale des allocations par une unicité des allocations ACTIVE, et poursuivi l'audit du rangement et des transitions logistiques. **Le back-end n'est pas fini ; le front-end ne doit pas commencer.** 4.4.1 à 4.4.3 restent validées au niveau du développement, 4.4.4 à 4.4.8 restent codées sans validation fonctionnelle authentifiée, 4.4.9 reste partielle et 4.4.10 n'a pas commencé. Avancement validé : **3/10 étapes (30 %)**. Première étape à clore : 4.4.9, après les vérifications fonctionnelles des actions codées.

## B. Corrections C07 à C11

| Point | Problème et correction | Fichier | Vérification | Statut |
| --- | --- | --- | --- | --- |
| C07 | La remise ne liait pas explicitement les allocations à son équipe. La lecture inclut maintenant `handoffs.equipeId`, `handoffs.equipe.ordreMontageId` et `allocations.equipe.ordreMontageId`. Une allocation d'une autre équipe ou d'un autre ordre est refusée, avec ou sans remise. | `lib/actions/piece-release-execution.ts`, autour de `hasHandoff` | TypeScript, inspection | Codée, test DB requis |
| C08 | La validation de consommation contrôlait la réception mais pas l'ordre de l'équipe. Elle exige `handoff.equipe.ordreMontageId === r.ordreMontageId`, une seule remise RECUE et l'appartenance de chaque allocation à l'équipe de la remise avant tout décrément de stock. | `lib/actions/piece-consumption-validation.ts`, autour de `handoff` | TypeScript, inspection | Codée, test DB requis |
| C09 | L'unicité globale `(reservationId, sparePartId)` empêchait une nouvelle allocation après CANCELLED. Le schéma Prisma ne déclare plus cette unicité ; un index SQL unique partiel impose l'unicité seulement pour `status = 'ACTIVE'`. La recherche des allocations actives existante peut ainsi créer une nouvelle ligne sans modifier l'historique. | `prisma/schema.prisma`, `prisma/migration-drafts/us-cu-04-allocation-active-index.sql`, `lib/actions/piece-allocation.ts` (relecture) | Test SQL avec rollback : ancienne CANCELLED puis ACTIVE acceptées, deuxième ACTIVE rejetée ; 0 ligne persistante | Appliquée localement |
| C10 | Les engagements PENDING n'étaient pas explicitement considérés lors de l'écriture d'une réservation. Les demandes et déclarations PENDING sont lues dans la transaction ; le nouveau solde doit les couvrir. Le code existant ne permet aucune réduction : la planification refuse une quantité inférieure à la réservation propre, et l'écriture exige `releasedQuantity = 0`, `consumedQuantity = 0`, aucune allocation ni remise. Le refus ajouté lance une erreur pour annuler le verrou technique. | `lib/actions/piece-reservation.ts`, boucle `decision.changes` | TypeScript, inspection | Codée ; test DB à faire |
| C11 | Des refus après `lockActiveOrder` validaient son `updatedAt`. Les refus métier lancent désormais `CancelOrdreRejected`, convertie en résultat hors transaction après rollback. Les messages sont conservés. | `lib/actions/ordre-montage.ts`, `cancelOrdreMontage()` | TypeScript, inspection | Codée ; test rollback DB à faire |

Extraits essentiels : `a.equipe.ordreMontageId !== r.ordreMontageId` ; `handoff.equipe.ordreMontageId !== r.ordreMontageId` ; `WHERE "status" = 'ACTIVE'` sur l'index ; `throw new CancelOrdreRejected(...)` après le verrou. Les lignes exactes sont à relever dans les fichiers avant toute reprise car les versions non commitées peuvent évoluer.

## C. Prisma et SQL

`PieceReservationAllocation` conserve `cancelledQuantity`, `returnedQuantity`, `consumedQuantity` et leurs contraintes de l'intervention V2. La seule adaptation Prisma de cette intervention est la suppression de `@@unique([reservationId, sparePartId])`. Le SQL distinct `us-cu-04-allocation-active-index.sql` exécute dans une transaction :

```sql
DROP INDEX "PieceReservationAllocation_reservationId_sparePartId_key";
CREATE UNIQUE INDEX "PieceReservationAllocation_active_reservation_spare_part_key"
ON "PieceReservationAllocation" ("reservationId", "sparePartId")
WHERE "status" = 'ACTIVE';
```

Destination avant écriture : conteneur `kpandji-postgres-local`, hôte `127.0.0.1:5433`, base `kpandji_local`, utilisateur `kpandji`. Le comptage donnait zéro allocation. `docker cp` puis `docker exec ... psql -v ON_ERROR_STOP=1 -f /tmp/us-cu-04-allocation-active-index.sql` a retourné `BEGIN`, `DROP INDEX`, `CREATE INDEX`, `COMMIT`, code 0. Le catalogue confirme la définition unique partielle. Un test SQL dans une transaction avec rollback a inséré une allocation historique CANCELLED et une nouvelle ACTIVE sur le même couple, puis a confirmé que la deuxième ACTIVE échoue sur le nouvel index. La transaction a été annulée ; comptage final des lignes de test : 0. Les déclencheurs de clés étrangères ont été désactivés **dans cette transaction de test uniquement** pour isoler l'index ; ce test n'est pas une validation complète du parcours métier. Le fichier temporaire local a été supprimé.

Le schéma Prisma ne représente pas les index partiels. Garder le script SQL complémentaire avec les futures migrations ; ne pas générer à l'aveugle une migration qui recréerait l'unicité globale. Aucun ancien script n'a été rejoué.

## D. Étape 4.4.9 — parcours et état réel

Parcours observé : la page manager `conteneur-transit` appelle `markConteneurAsArrive` ; la page manager `conteneur-arrives` appelle `orderDepotageForConteneur` ; la page magasinier `verification` appelle `markConteneurAsVerifie`, qui place des pièces en VERIFIER ; la page magasinier `stockage` affiche les pièces dont `statusVerification` vaut RETROUVE ou MODIFIE. `StorageDialog` crée ou sélectionne un emplacement, puis appelle `PATCH /api/spare-parts`. Ce PATCH exige désormais un magasinier actif, un emplacement existant, une pièce en VERIFIER, un statut RETROUVE ou MODIFIE et aucune allocation ACTIVE ; `updateMany` conditionnel refuse une transition simultanément modifiée. Aucune référence officielle n'est exigée : une pièce vérifiée mais non référencée peut être rangée et reste non réservable.

| Transition | État actuel du contrôle |
| --- | --- |
| TRANSITE / RENSEIGNE → ARRIVE | Action manager identifiée ; les pièces RANGE sont exclues de l'écriture collective |
| ARRIVE → DEPOTAGE_EN_COURS | Filtre ARRIVE déjà présent dans l'action manager |
| DEPOTAGE_EN_COURS → DECHARGE | Action magasinier protégée ; RANGE exclu, autres prédécesseurs encore à examiner |
| DECHARGE / étape de vérification → VERIFIER | Action magasinier déjà protégée ; RANGE exclu, tous les prédécesseurs encore à vérifier |
| VERIFIER, RETROUVE ou MODIFIE → RANGE | Route conditionnelle renforcée, emplacement valide exigé |
| RANGE → étape antérieure | Exclu des écritures collectives examinées ; audit de tous les autres chemins encore nécessaire |

Les fonctions `markConteneurAsArrive`, `orderDepotageForConteneur`, `markConteneurAsDecharge`, `markConteneurAsVerifie`, `markConteneurAsRenseigne` et `validateConteneur` ont été relues. Des contrôles de rôle actif ont été ajoutés aux chemins manager et magasinier identifiés ; `markConteneurAsVerifie` en possédait déjà un. La route de rangement est limitée à l'étape VERIFIER conformément au parcours observé, après une vérification RETROUVE/MODIFIE.

**Blocage de clôture 4.4.9 :** plusieurs actions collectives mettent à jour les pièces avec `where: {etapeSparePart: {not: "RANGE"}}` mais mettent ensuite à jour le conteneur indépendamment. Si un conteneur contient à la fois des pièces RANGE et des pièces non RANGE, son statut peut avancer tandis que les pièces RANGE restent à leur état. Les autres prédécesseurs autorisés de `markConteneurAsRenseigne`, `validateConteneur` et `markConteneurAsDecharge` ne sont pas entièrement vérifiés. L'audit des autres écritures de quantité, référence et allocations actives n'est pas achevé. Il faut fermer ces chemins dans des transactions avec contrôles d'état cohérents, sans inventer de transition métier. **4.4.9 n'est donc pas déclarée terminée.**

## E. Étape 4.4.10 et contrat des lectures

Conformément à l'ordre demandé, 4.4.10 n'a pas commencé. La lecture existante `getPieceStockAvailability(orderId?: string)` de `lib/actions/piece-stock-availability.ts` fournit `{success:true,data:{references,order}}` pour CHEFUSINE ou MAGASINIER actif, avec transaction RepeatableRead ; l'ordre inclut statut et quantités de sa composition. Elle n'inclut pas encore noms et codes des références, VIN, remises, engagements PENDING, demandes, déclarations ou historique des mouvements. La lecture historique de l'US-CU-03 est dans `lib/actions/ordre-montage-history.ts` et peut être réutilisée pour les ordres annulés. Les futurs contrats doivent restreindre le CHEFEQUIPE à ses équipes et fournir au MAGASINIER les allocations et lots nécessaires à `executePieceRelease`.

## F et G. Fichiers et avancement

Fichiers effectivement modifiés ici : `lib/actions/piece-release-execution.ts` (C07), `lib/actions/piece-consumption-validation.ts` (C08), `lib/actions/piece-reservation.ts` (C10), `lib/actions/ordre-montage.ts` (C11), `prisma/schema.prisma` et `prisma/migration-drafts/us-cu-04-allocation-active-index.sql` (C09), `app/api/spare-parts/route.ts`, `lib/actions/conteneur.ts`, `lib/actions/subcase.ts` (4.4.9). Les autres modifications affichées par Git proviennent de l'état antérieur et ont été préservées.

| Étape | Statut final | Vérification / suite |
| --- | --- | --- |
| 4.4.1–4.4.3 | TERMINÉES au niveau du développement | Tests fonctionnels globaux reportés |
| 4.4.4–4.4.8 | PARTIELLES : actions codées | Essais authentifiés et scénarios métier réels à exécuter |
| 4.4.9 | PARTIELLE | Clore l'audit et les transitions collectives |
| 4.4.10 | NON COMMENCÉE | Développer les lectures après clôture 4.4.9 |

## H. Critères d'acceptation

C07/C08/C10/C11 : satisfaits par inspection et compilation, pas par test authentifié. C09 : satisfait par schéma, catalogue et test SQL ciblé avec rollback. Passage conditionnel à RANGE : satisfait par inspection, pas par test fonctionnel. Toutes les transitions logistiques et consultations futures : partiellement satisfaites ou non satisfaites. Le critère **10/10 back-end** n'est pas atteint.

## I. Commandes et résultats

- `npx prisma validate` : code 0.
- `npx prisma generate` : code 0.
- `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit --incremental false` : code 0.
- `node --test tests/montage-readiness.test.cjs tests/check-montage-readiness.test.cjs tests/piece-reservation-policy.test.cjs tests/ordre-montage-validation.test.cjs tests/piece-stock-availability.test.cjs` : code 0, 56 réussis, 0 échec.
- `git diff --check` : code 0 ; avertissements de conversion LF/CRLF.
- Vérifications SQL locales : destination vérifiée, script appliqué, index constaté dans le catalogue, test ciblé avec rollback passé. Aucun test Clerk ni campagne de concurrence exécuté.

## J. Git

Branche `chefusine/work`. `git diff --stat` au dernier contrôle : 12 fichiers suivis, 263 ajouts et 87 suppressions ; il exclut tous les fichiers non suivis. `git status --short` listait les modifications de `app/api/spare-parts/route.ts`, `lib/actions/conteneur.ts`, `lib/actions/ordre-montage-history.ts`, `lib/actions/ordre-montage.ts`, `lib/actions/piece-allocation.ts`, `lib/actions/piece-handoff.ts`, `lib/actions/piece-reservation.ts`, `lib/actions/subcase.ts`, `lib/check-montage-readiness.ts`, `lib/piece-quantity.ts`, `lib/team-order-guard.ts` et `prisma/schema.prisma`. Les rapports V1/V2, les actions US04, les scripts SQL US04 et les tests ciblés étaient non suivis ; le présent rapport V3 et le script d'index s'y ajoutent. Aucun commit ni push. Aucun fichier `.env` modifié. Aucune base distante consultée ou modifiée.

## K et L. Front-end et validations reportées

Aucun fichier front-end n'a été modifié. Les pages existantes à faire évoluer après clôture sont celles de `chefusine`, `magasinier` et `chefequipe` relatives aux pièces et à la régularisation ; réutiliser les actions `requestPieceRelease`, `executePieceRelease`, `declarePieceConsumption`, `cancelPieceConsumption`, `validatePieceConsumption` et les futures lectures de 4.4.10. Les contrats exacts des actions d'écriture sont dans le rapport V2 et leurs fichiers. Les tests Clerk, essais de concurrence, scénarios SQL métier étendus et validation visuelle sont reportés à la validation globale. Les protections de transition et lectures manquantes restent, elles, du développement indispensable.

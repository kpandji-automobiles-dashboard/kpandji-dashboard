# KPANDJI — Transmission US-CU-04 back-end

## A. Résumé exécutif

Branche `chefusine/work`. L'état initial comportait des modifications non commitées de `prisma/schema.prisma` et `lib/actions/piece-reservation.ts`, ainsi que les nouveaux fichiers de schéma SQL, validation Zod et disponibilité. Ces éléments ont été préservés. Pendant cette intervention, j'ai ajouté le calcul des disponibilités, une lecture serveur, un verrou de régularisation et la création des demandes de libération. Le front-end et la base n'ont pas été modifiés.

**État final : 1 étape terminée sur 10 avec certitude (4.4.1, déjà développée) ; 4.4.2 et 4.4.3 sont partielles, 4.4.4 est codée mais non validée en base ; 4.4.5 à 4.4.10 restent à faire.** Pourcentage indicatif : 20 % du plan, non équivalent à une validation fonctionnelle. La première étape à terminer est 4.4.2.

## B. Avancement dans l'ordre prescrit

| Étape | Statut | Réalisé et vérifié | Reste |
| --- | --- | --- | --- |
| 4.4.1 Zod | TERMINÉE par inspection | Quatre schémas stricts, quantités positives, doublons refusés, confirmation physique obligatoire dans `lib/piece-reservation-validation.ts` | Tests ciblés des schémas souhaitables |
| 4.4.2 Disponibilité | PARTIELLE | Fonctions pures, 4 tests, lecture serveur avec session Clerk, rôle actif et transaction RepeatableRead | Vérifier les données réelles et les cas historiques en base locale ; auditer tous les statuts d'allocations |
| 4.4.3 Transactions | PARTIELLE | `lockOrderForRegularization()` partage le verrou de ligne de l'ordre, tout en autorisant ANNULE | Revue complète des chemins concurrents, tests locaux |
| 4.4.4 Demande | PARTIELLE | `requestPieceRelease()` contrôle CHEFUSINE, quantité restante et demandes PENDING, sans changer le stock | Test en base locale et décision sur les demandes devenues obsolètes |
| 4.4.5 Exécution | BLOQUÉE | Modèles et contraintes lus | Décision sur les allocations partiellement libérées avant remise et les retours répartis sur plusieurs lots |
| 4.4.6 Déclaration | NON COMMENCÉE | — | Action CHEFEQUIPE et contrôles d'équipe/réception |
| 4.4.7 Validation | NON COMMENCÉE | — | Transaction de consommation et mouvement |
| 4.4.8 Libération automatique | NON COMMENCÉE | Annulation existante inspectée, non modifiée | Ajouter mouvement transactionnel sans demande fictive |
| 4.4.9 Transitions | NON COMMENCÉE | — | Audit ciblé et correction des transitions |
| 4.4.10 Lectures | NON COMMENCÉE | La disponibilité de 4.4.2 fournit une première lecture | Autres lectures et validation globale |

Les travaux préparatoires 4.4.3 et 4.4.4 ne permettent pas de sauter la validation de 4.4.2.

## C. Fichiers créés ou modifiés pendant cette intervention

- `lib/piece-stock-availability.ts` : calcul pur des quatre quantités et disponibilité par ordre, lignes 4–82. Le type d'entrée préexistant a été conservé et complété.
- `lib/actions/piece-stock-availability.ts` : `getPieceStockAvailability()`, lignes 9–64 ; lit les pièces RANGE référencées, les réservations et allocations, sous une image cohérente RepeatableRead. Pas d'écriture métier.
- `lib/team-order-guard.ts` : `lockOrderForRegularization()`, ligne 42 ; verrouille l'ordre par écriture de `updatedAt` et autorise ANNULE. Ce verrou est utilisé par l'action de demande.
- `lib/actions/piece-release-request.ts` : `requestPieceRelease()`, ligne 10 ; demande de libération atomique, sans libération immédiate.
- `tests/piece-stock-availability.test.cjs` : quatre tests de calcul, comptage et incohérences.
- `RAPPORT_US_CU_04_BACKEND.md` : transmission présente.

Les modifications préexistantes de `lib/actions/piece-reservation.ts`, `prisma/schema.prisma`, `prisma/migration-drafts/us-cu-04.sql` et `lib/piece-reservation-validation.ts` ont été préservées. Le diff stat ne liste pas les fichiers non suivis.

## D. Contrats utilisables

`calculateStockAvailability(input: StockAvailabilityInput): ReferenceAvailability[]` : fonction pure, sans rôle ni effet de bord. L'entrée contient les stocks RANGE officiellement référencés, toutes les réservations ACTIVE, y compris celles d'ordres annulés, et leurs allocations. Elle lève une erreur en cas de compteurs négatifs, de dépassement ou de stock impossible. Exemple : `calculateStockAvailability({ stocks: [{pieceReferenceId: "p", quantity: 100}], reservations: [], allocations: [] })` rend pour `p` un stock comptable et libre de 100.

`calculateOrderAvailability(input, orderId, requirements, consumedHistory = []): OrderReferenceAvailability[]` : fonction pure ; reçoit la composition officielle et l'historique consommé de l'ordre. Elle sépare la réservation propre de celle des autres ordres et signale `missing`. Composition absente ou invalide : erreur.

`getPieceStockAvailability(orderId?: string)` : action serveur CHEFUSINE ou MAGASINIER actif. Sans ID : disponibilités par référence. Avec ID : ajoute statut de l'ordre et lignes de sa composition. Sortie `{success:true,data:{references,order}}` ou `{success:false,error}`. Identité exclusivement tirée de Clerk. Transaction RepeatableRead. Les pièces sans `pieceReferenceId` sont exclues du calcul mais restent dans l'inventaire historique.

`lockOrderForRegularization(tx: Prisma.TransactionClient, orderId: string)` : retourne `{id, ordreMontageFlag}` ou lance `TeamOrderBlocked`. À appeler dans une transaction Serializable avant de modifier des réservations d'un ordre, y compris ANNULE. Ne permet aucune réservation ou remise normale sur un ordre annulé.

`requestPieceRelease(input: unknown)` : action serveur CHEFUSINE actif ; entrée `{reservationId:string, quantity:number, reason:string}`. Retour `{success:true,data:{id,requestedAt}}` ou `{success:false,error}`. Elle verrouille l'ordre, relit la réservation, vérifie `ACTIVE`, puis exige `quantity <= restant - somme(demandes PENDING)`. Seule une ligne `PieceReleaseRequest` est créée. Aucun compteur ni stock ne change. Exemple : `await requestPieceRelease({reservationId:"r",quantity:2,reason:"Retour prévu"})`. À tester sur la base locale avant usage.

## E. Quantités et exemple

`stockComptable = somme(SparePart.quantity)` pour les pièces RANGE et référencées. `réservéRestant = somme(quantity - releasedQuantity - consumedQuantity)` des réservations ACTIVE. `sortiDuMagasin = somme(quantity - returnedQuantity - consumedQuantity)` des allocations remises, y compris EN_ATTENTE_RECEPTION ; les allocations CANCELLED ne comptent pas. `présencePhysique = stockComptable - sortiDuMagasin`. `stockLibre = stockComptable - réservéRestant`. `disponiblePourCompléterOrdre = stockLibre + réservationPropreRestante`. `manquant = max(0, besoinOfficiel - déjàConsomméParOrdre - disponiblePourCompléterOrdre)`.

Exemple vérifié par test : comptable 100, réservé 30, remis 20 : physique 80, libre 70. Après consommation validée de 15 : comptable 85, réservé 15, encore dehors 5, physique 80, libre 70. Après retour et libération de 5 : comptable 85, réservé 10, physique 85, libre 75. Une demande seule ne change aucun de ces chiffres.

## F. Sécurité et intégrité

Les lectures et demandes utilisent l'ID Clerk de la session puis le rôle et `isActive` Prisma. Les écritures de demande utilisent une transaction Serializable et le même verrou de ligne de l'ordre que les opérations normales. Le schéma Zod empêche les quantités non entières, non positives et les motifs vides. Les demandes PENDING diminuent le solde encore demandable, sans augmenter le stock libre. La contrainte SQL de l'étape 4.3 reste en place.

Limites : la lecture serveur et la nouvelle action n'ont pas été testées avec Clerk ni sur les tables locales. Le comportement des lots partiellement libérés et des demandes obsolètes n'est pas décidé. Les chemins historiques de modification de `SparePart` restent à auditer en 4.4.9. Aucun résultat de compilation ne prouve l'intégrité de l'exécution SQL.

## G. Décisions techniques et décisions métier ouvertes

Décisions techniques : calcul fail-closed devant les quantités incohérentes ; lecture RepeatableRead pour un instantané cohérent ; verrou commun d'ordre pour une future régularisation ; agrégation des demandes PENDING avant toute nouvelle demande. Aucun statut métier ni modèle n'a été ajouté.

**Décision métier requise avant 4.4.5 :** si une allocation de 10 pièces avant remise doit être libérée à hauteur de 3, `CANCELLED` signifie aujourd'hui annulation totale. Options : (1) permettre une allocation ACTIVE partielle avec `returnedQuantity = 3`, en précisant que ce compteur peut signifier annulation avant remise ; (2) ajouter un compteur distinct d'annulation avant remise ; (3) imposer la libération de l'allocation entière. Recommandation : compteur distinct pour garder une traçabilité exacte, mais cela demande validation et adaptation de schéma.

Autres décisions : règle de choix des lots lorsque plusieurs allocations sont remises ; preuve du retour réel de chaque lot ; sort d'une demande PENDING après libération automatique ; sort d'une déclaration PENDING devenue inexécutable. Ne pas affecter arbitrairement les quantités aux lots.

## H. Vérifications effectuées

| Commande | Résultat |
| --- | --- |
| `node --test tests/montage-readiness.test.cjs tests/check-montage-readiness.test.cjs tests/piece-reservation-policy.test.cjs tests/ordre-montage-validation.test.cjs` | Code 0, 50 réussis, 0 échec |
| `node --test tests/piece-stock-availability.test.cjs` | Code 0, 4 réussis, 0 échec |
| `npx prisma validate` | Code 0, schéma valide ; aucune connexion DB |
| `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit --incremental false` | Premier passage code 1 (deux erreurs de typage dans la nouvelle lecture), corrigées ; dernier passage code 0 |
| `git diff --check` | Code 0, avertissements de fins de ligne uniquement |

`prisma generate` non exécuté : aucun modèle Prisma modifié pendant cette intervention. Aucun test Clerk réel ni test SQL fonctionnel n'a été exécuté.

## I. Critères d'acceptation

- Schémas d'entrée : satisfaits par inspection du code.
- Distinction comptable, physique, réservé, libre : satisfaite et testée en fonction pure.
- Disponibilité par ordre : satisfaite en fonction pure, lecture serveur non testée fonctionnellement.
- Sécurité des consultations : contrôles présents par inspection, pas de test Clerk.
- Verrou de régularisation : présent par inspection, concurrence non testée.
- Demande de libération : présente par inspection, non testée en base.
- Exécution de libération, consommation, mouvements, transitions et consultations complètes : non satisfaits.
- Libération partielle des allocations et choix de lots : bloqués par décision métier.

## J. Git et base

Branche `chefusine/work`. État au dernier contrôle :

```text
 M lib/actions/piece-reservation.ts
 M lib/team-order-guard.ts
 M prisma/schema.prisma
?? lib/actions/piece-release-request.ts
?? lib/actions/piece-stock-availability.ts
?? lib/piece-reservation-validation.ts
?? lib/piece-stock-availability.ts
?? prisma/migration-drafts/us-cu-04.sql
?? tests/piece-stock-availability.test.cjs
```

`git diff --stat` : 3 fichiers suivis, 148 ajouts, 27 suppressions ; les nouveaux fichiers non suivis n'y figurent pas. Après création du présent rapport, celui-ci est aussi non suivi. Aucune commande de mutation de base exécutée pendant cette intervention ; aucune base distante consultée ou modifiée. Aucun commit, push, migration ou db push.

## K. Reprise exacte

Ouvrir d'abord `lib/actions/piece-stock-availability.ts`, vérifier sur la base Docker locale la cohérence des stocks et des allocations réelles, puis compléter les tests de l'étape 4.4.2. Examiner ensuite `lib/team-order-guard.ts` et tous les chemins d'écriture concurrents pour clore 4.4.3, puis tester `requestPieceRelease()` en 4.4.4. Avant 4.4.5, faire valider les décisions sur allocation partielle et choix des lots. Les futures interfaces utiliseront `getPieceStockAvailability`, `requestPieceRelease`, puis les futures actions d'exécution, déclaration, validation et historique. Les optimisations et tests exhaustifs restent reportés.

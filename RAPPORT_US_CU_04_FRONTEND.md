# KPANDJI — US-CU-04 — Rapport de développement front-end

## A. Résumé exécutif

Branche `chefusine/work`. État initial : back-end 4.4.1 à 4.4.10 considéré terminé au niveau du développement ; les pages de stock, remises, montage et réception existaient mais ne présentaient pas les nouveaux soldes, demandes, déclarations et mouvements de l'US-CU-04. L'arbre Git contenait déjà de nombreuses modifications non commitées ; elles ont été conservées.

État final : **7/7 étapes de développement front-end réalisées (100 %)**. Les trois rôles disposent des consultations et opérations prévues. La compilation TypeScript, la validation Prisma et les 59 tests ciblés passent. **La validation fonctionnelle avec des sessions Clerk et PostgreSQL n'a pas été exécutée** ; elle reste nécessaire avant une clôture fonctionnelle ou une mise en service. Aucun blocage technique restant n'empêche de commencer la clôture technique ciblée.

## B. Audit initial et organisation

| Page existante | État constaté | Évolution |
| --- | --- | --- |
| `/magasinier/stockdisponible` | Inventaire physique des pièces `RANGE`, recherche et filtres ; `SparePart.quantity` présenté sous un intitulé pouvant laisser croire à du stock libre | Synthèse par référence officielle depuis `getPieceStockAvailability()` ; libellés comptables clarifiés ; pièces non référencées séparées ; inventaire conservé |
| `/magasinier/remises-pieces` | Réservation et remise avec la quantité initiale, sans consultation détaillée ni libération | Espace de pilotage paginé et détails ; anciennes remises conservées ; choix des lots et exécution des demandes |
| `/magasinier/attributionpieces` et `[id]` | Liste historique orientée vers les montages déjà en exécution ; sélection de lots non filtrée sur les références réservées | Accès aux équipes avec réservations actives avant le démarrage ; lots limités aux références de leur ordre ; garde de rôle actif |
| `/chefusine/montage` | Cartes de montage et `OrderLifecycle` pour les ordres annulés | Panneau de pièces séparé des cartes : besoins, demandes de libération, validation/annulation des déclarations et historique |
| `/chefequipe/reception-pieces` | Confirmation de réception uniquement | Déclaration progressive par allocation reçue, limites indicatives et suivi des statuts |

Les composants `Card`, `Button`, `Badge` et les couleurs du dashboard ont été conservés. Les nouvelles lectures sont appelées via les Server Actions existantes. Les erreurs et états de chargement sont visibles. La navigation utilise les routes existantes et leurs menus existants.

## C. Étapes 4.5.1 à 4.5.7

| Étape | Réalisation et actions serveur | Critère de clôture / état |
| --- | --- | --- |
| **4.5.1 Audit** | Vérification des cinq routes, des menus, des actions de lecture/écriture, de l'allocation héritée et des types réels. Organisation retenue : un panneau partagé pour CHEFUSINE/MAGASINIER, réception étendue dans la page CHEFEQUIPE. | Correspondance pages/actions établie. **Terminé** |
| **4.5.2 Stock** | `stockdisponible/page.tsx` utilise `getPieceStockAvailability()` et montre stock comptable, présence physique, réservé restant et libre. Les pièces sans référence restent hors du libre. L'inventaire, les emplacements, recherche et filtres existants restent. `loading.tsx` et message d'erreur ajoutés. | Quatre soldes explicites et inventaire conservé. **Terminé** |
| **4.5.3 Réservations/remises** | `RemisesClient` intègre `PieceOrderDesk`. `listPieceOrders(page)` évite la limite silencieuse des 50 premiers ordres. `getPieceStockAvailability(orderId)` donne besoins et manque ; `reservePiecesForOrder` garde la réservation intégrale. `getPieceOrderDetails` donne solde, allocations et remises. Le parcours d'allocation existant appelle `saveSparePartAttribution` puis `allocateReservedPieces` ; le magasinier choisit le lot. `deliverReservedPieces` conserve la remise. `executePieceRelease` reçoit la part non allouée, les allocations choisies et la confirmation physique non précochée. | Réservation, allocation, remise et libération raccordées ; aucune action normale sur un ordre annulé. **Terminé** |
| **4.5.4 Chef d'usine** | `PieceOrderDesk` ajouté à `/chefusine/montage` sans surcharger les cartes. Lecture des besoins, réservations, remises, déclarations et historique. `requestPieceRelease` exige quantité engageable et motif ; `validatePieceConsumption` demande confirmation avant baisse comptable ; `cancelPieceConsumption` exige un motif. Aucun bouton magasinier. | Opérations CHEFUSINE raccordées selon statut. **Terminé** |
| **4.5.5 Chef d'équipe** | `ReceptionsClient` conserve `confirmPieceReceipt`, puis lit `getMyTeamPieceDetails` pour les ordres de ses remises. Il présente les allocations reçues, le consommé, le solde et le PENDING. `declarePieceConsumption` envoie une ou plusieurs lignes d'une même réservation avec quantités entières positives. Aucune validation par CHEFEQUIPE. | Déclaration et suivi raccordés ; serveur limite aux équipes du compte connecté. **Terminé** |
| **4.5.6 Régularisation/historique** | Ordres normaux et annulés séparés, avec état de régularisation et PENDING. Les ordres annulés sans réservation restent listés. Actions autorisées de libération/consommation restent visibles sans réactiver l'ordre. Mouvements RELEASE et CONSUME affichés avec quantités, acteur, date, source et allocations. Les indicateurs `vinIsSnapshot` et `modelIsSnapshot` signalent les replis non historiques. `OrderLifecycle` de l'US-CU-03 est conservé. | Historique et régularisation accessibles. **Terminé** |
| **4.5.7 Intégration** | Routes et menus contrôlés ; boutons désactivés pendant les mutations, succès après réponse serveur, actualisation après succès. Vérifications techniques ci-dessous. | Compilation et tests purs réussis ; tests fonctionnels reportés. **Terminé au développement** |

## D. Parcours utilisateur

| Parcours | Page et geste | Action serveur | Résultat attendu |
| --- | --- | --- | --- |
| 1. Stock | MAGASINIER ouvre `/magasinier/stockdisponible` | `getPieceStockAvailability()` | Quatre soldes par référence, inventaire et pièces non référencées |
| 2. Besoins | MAGASINIER ou CHEFUSINE choisit un ordre | `listPieceOrders`, `getPieceOrderDetails`, `getPieceStockAvailability(orderId)` | Composition, besoins, réservé, consommé, disponible et manque |
| 3. Réservation/allocation | MAGASINIER réserve, puis choisit une équipe et des lots | `reservePiecesForOrder`, puis `saveSparePartAttribution` → `allocateReservedPieces` | Réservation complète et allocations enregistrées sans baisse du stock comptable |
| 4. Remise/réception | MAGASINIER remet ; CHEFEQUIPE confirme | `deliverReservedPieces`, `confirmPieceReceipt` | Remise enregistrée puis statut `RECUE` |
| 5. Demande de libération | CHEFUSINE indique quantité et motif | `requestPieceRelease` | Demande PENDING ; aucun stock libéré à ce stade |
| 6. Exécution | MAGASINIER choisit la part non allouée et les lots, confirme la vérification physique | `executePieceRelease` | Solde libéré et mouvement historisé selon les lots choisis |
| 7. Déclaration | CHEFEQUIPE saisit les quantités des allocations reçues | `declarePieceConsumption` | Déclaration PENDING ; stock comptable inchangé |
| 8. Validation | CHEFUSINE confirme une déclaration PENDING | `validatePieceConsumption` | Consommation validée, stock comptable diminué côté serveur, mouvement créé |
| 9. Annulation | CHEFUSINE indique le motif sur une déclaration PENDING | `cancelPieceConsumption` | Déclaration CANCELLED conservée dans l'historique |
| 10. Ordre annulé | Chaque rôle ouvre le détail d'un ordre ANNULE | Lectures et actions de régularisation ci-dessus | Solde régularisé progressivement ; ordre reste ANNULE |
| 11. Historique | CHEFUSINE ou MAGASINIER ouvre les détails et l'historique | `getPieceOrderDetails` ; `getCancelledOrders` dans `OrderLifecycle` | Mouvements et acteurs consultables, sans inventer une valeur historique absente |

## E. Inventaire des composants et fichiers de cette intervention

| Chemin | Type, responsabilité, props principales |
| --- | --- |
| `components/pieces/PieceOrderDesk.tsx` **créé** | Client Component partagé ; `role: "magasinier" | "chefusine"`. Liste paginée, lecture de l'ordre, soldes et historique. Appelle les lectures et mutations autorisées au rôle indiqué ; le serveur revérifie toujours le rôle. Inclut un formulaire local de libération physique. |
| `app/(dashboard)/magasinier/stockdisponible/page.tsx` **modifié** | Server Component ; garde MAGASINIER, lit `getPieceStockAvailability`, conserve les données de l'inventaire existant. |
| `app/(dashboard)/magasinier/stockdisponible/loading.tsx` **créé** | État de chargement de la route. |
| `components/StockDisponibleSparePartsClient.tsx` **modifié** | Client Component existant ; libellés des quantités de lot précisés. Props existantes `spareParts`. |
| `app/(dashboard)/magasinier/remises-pieces/page.tsx` **modifié** | Server Component ; garde MAGASINIER, fournit seulement les réservations normales actives et les équipes à la zone de remise. |
| `app/(dashboard)/magasinier/remises-pieces/RemisesClient.tsx` **modifié** | Client Component ; `rows`. Héberge `PieceOrderDesk`, conserve `deliverReservedPieces` et relie chaque équipe au choix des lots. |
| `app/(dashboard)/magasinier/attributionpieces/page.tsx` **modifié** | Server Component ; garde MAGASINIER et accès aux équipes avec réservation active, même avant exécution du montage. |
| `app/(dashboard)/magasinier/attributionpieces/[id]/page.tsx` **modifié** | Server Component ; garde MAGASINIER, limite les lots aux références réservées par l'ordre, récupère le montage lié à cet ordre ; refuse un ordre annulé. |
| `app/(dashboard)/magasinier/attributionpieces/[id]/AttributionPiecesDragDropClient.tsx` **modifié** | Client Component ; props `equipe`, `spareParts`, `montageId`. Appelle `saveSparePartAttribution`, bloque la double soumission et rafraîchit après succès. |
| `app/(dashboard)/chefusine/montage/page.tsx` **modifié** | Client Component existant ; `PieceOrderDesk` ajouté après `OrderLifecycle`. |
| `app/(dashboard)/chefequipe/reception-pieces/page.tsx` **modifié** | Server Component ; fournit `orderId` aux remises de l'équipe connectée. |
| `app/(dashboard)/chefequipe/reception-pieces/ReceptionsClient.tsx` **modifié** | Client Component ; props `rows`. Conserve `confirmPieceReceipt`, utilise `getMyTeamPieceDetails` et `declarePieceConsumption`. |
| `lib/actions/piece-operations-read.ts` **modifié** | Correction back-end minimale : la lecture CHEFEQUIPE expose par réservation le solde engageable et par allocation le PENDING et le déclarable. |

## F. Décisions métier D04-01 à D04-11 dans le front-end

| Décision | Respect dans l'interface |
| --- | --- |
| D04-01 Historisation | Mouvements RELEASE/CONSUME affichés avec acteur, date, source et allocations ; écriture laissée au back-end. |
| D04-02 Nouvelle réservation après libération | Une réservation terminée reste dans l'historique ; le bouton de réservation d'un ordre admissible rappelle l'action serveur sans réutiliser l'ancienne réservation. |
| D04-03 Libération | Demande CHEFUSINE distincte de l'exécution MAGASINIER ; confirmation physique ; PENDING n'est pas présenté comme stock déjà libéré. |
| D04-04 Consommation | Déclaration CHEFEQUIPE distincte de validation CHEFUSINE ; confirmation sur la baisse comptable. |
| D04-05 Progressivité | Champs quantitatifs et lignes d'allocation permettent des déclarations et libérations partielles. |
| D04-06 Ordres annulés | Visuellement séparés ; aucune nouvelle réservation, allocation ou remise ; régularisation conservée. |
| D04-07 Interfaces | Pages des trois rôles raccordées aux actions serveur existantes. |
| D04-08 Annulation avant remise | Le formulaire d'exécution distingue allocation non remise et retour après remise, sans inventer un retour. |
| D04-09 Identification des lots | MAGASINIER choisit explicitement les allocations, quantités et emplacements ; confirmation non précochée. |
| D04-10 Demandes obsolètes | Statuts de demandes visibles ; seules les demandes PENDING et réservations ACTIVE ont un bouton d'exécution. |
| D04-11 Engagements PENDING | Solde engageable affiché ; champs bornés par le solde indicatif ; serveur tranche définitivement. |

## G. Correction back-end indispensable

La lecture `getMyTeamPieceDetails` ne donnait que le solde de chaque allocation, sans les consommations PENDING ni la limite globale de la réservation. Le formulaire CHEFEQUIPE aurait pu présenter une quantité déjà engagée comme déclarable. `lib/actions/piece-operations-read.ts` ajoute une lecture des réservations des seules allocations de ses équipes, puis retourne `remaining`, `pendingRelease`, `pendingConsumption`, `engageable` par réservation et `remaining`, `pendingConsumption`, `declarable` par allocation. La lecture reste soumise au rôle CHEFEQUIPE actif, à l'ordre de l'équipe et à la transaction `RepeatableRead`. Aucune règle d'écriture n'a été modifiée.

## H. Critères d'acceptation et limites

| Catégorie | État |
| --- | --- |
| Implémenté et vérifié par compilation | Routes, types et imports des nouveaux composants ; TypeScript code 0 |
| Implémenté et vérifié par inspection | Garde des rôles des pages modifiées, choix manuel des lots, interdiction visuelle des opérations normales sur ANNULE, validation des formulaires et rafraîchissement |
| Implémenté mais non testé fonctionnellement | Tous les appels aux actions serveur depuis les trois rôles, dialogues/formulaires et rendu avec de vraies données |
| Partiellement implémenté | Aucun critère indispensable identifié comme partiel au niveau du code ; la validation fonctionnelle est distincte |
| Non implémenté | Aucun critère indispensable de cette mission ; les US-CU-05 à 08 sont hors périmètre |
| Bloqué | Aucun blocage de développement ; les essais authentifiés et en base sont reportés |

## I. Résultats techniques

| Commande | Code de sortie et résultat |
| --- | --- |
| `npx prisma validate` | **0** ; schéma valide |
| `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit --incremental false` | **0** ; aucune erreur TypeScript |
| `node --test tests/montage-readiness.test.cjs tests/check-montage-readiness.test.cjs tests/piece-reservation-policy.test.cjs tests/ordre-montage-validation.test.cjs tests/piece-stock-availability.test.cjs tests/piece-regularization-status.test.cjs` | **0** ; **59 réussis, 0 échec** |
| `git diff --check` | **1** : fins de ligne Windows interprétées comme espaces finaux dans des fichiers modifiés du dépôt |
| `git -c core.whitespace=cr-at-eol diff --check` | **0** ; aucune erreur d'espacement après prise en compte de CRLF |

La tentative de normaliser trois fichiers entiers en LF a gonflé artificiellement le diff ; leurs fins de ligne initiales ont été rétablies. Le contrôle adapté à CRLF a ensuite réussi. Aucun test n'a été supprimé.

## J. État Git

Branche : `chefusine/work`. `git status --short` signale les douze fichiers front-end modifiés/créés listés dans E, l'action de lecture modifiée, ainsi que les changements back-end antérieurs déjà présents. Les rapports V1 à V4, actions US-CU-04, scripts SQL et tests non suivis préexistants sont préservés. Le présent rapport est également non suivi.

`git diff --stat` avant le présent rapport : **22 fichiers suivis**, **549 insertions**, **256 suppressions** à l'échelle de tout l'arbre de travail ; il ne compte pas les fichiers nouveaux non suivis. Ces chiffres englobent des modifications antérieures, pas seulement cette intervention. Aucun commit, push, migration, `db push` ou déploiement n'a été effectué. Neon n'a été ni consultée ni modifiée ; aucun fichier d'environnement n'a été modifié.

## K. Travaux reportés

- **Fonctionnel PostgreSQL local :** réservation, allocation, remise, réception, libération et consommation avec des données représentatives, y compris des ordres annulés.
- **Clerk :** ouvrir chaque route et exécuter chaque action avec les trois rôles, puis vérifier le refus des autres rôles.
- **Concurrence :** soumissions simultanées, plusieurs sessions et conflit de stock.
- **Visuel/end-to-end :** inspection responsive, accessibilité et parcours complets dans un navigateur connecté.
- **Facultatif :** optimisation du chargement et ajustements visuels après observation des parcours réels.

## L. Conclusion

Les sept étapes front-end sont **terminées au niveau du développement** et le projet compile. Les fonctionnalités indispensables de l'US-CU-04 sont raccordées pour MAGASINIER, CHEFUSINE et CHEFEQUIPE. L'US-CU-04 peut passer à sa **clôture technique ciblée**, puis à la validation fonctionnelle globale. Aucun blocage métier nouveau n'a été identifié.

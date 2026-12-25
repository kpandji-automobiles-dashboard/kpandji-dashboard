# KPANDJI — US-CU-04 — Rapport back-end V4

## 1. État du développement

Les étapes **4.4.9 (transitions du stock)** et **4.4.10 (consultations)** sont terminées au niveau du développement local. Avec les étapes 4.4.1 à 4.4.8 tenues pour terminées selon la mission, le back-end atteint **10/10 étapes de développement**. Cela ne vaut pas validation fonctionnelle : les nouveaux parcours n'ont pas été exécutés avec Clerk et la base PostgreSQL. Le front-end de l'US-CU-04 peut commencer en utilisant les contrats ci-dessous.

## 2. Transitions logistiques

Chaque transition collective modifiée contrôle le rôle actif côté serveur, l'état précédent du conteneur, puis met à jour le conteneur, les pièces et les commandes compatibles dans une transaction `Serializable`. Une pièce déjà `RANGE` ne repasse pas à un stade antérieur. Un conteneur peut contenir des pièces à des stades différents ; seules les pièces éligibles avancent.

| Action | Rôle | Conteneur avant → après | Pièces avant → après | Refus ou exclusion |
| --- | --- | --- | --- | --- |
| `updateConteneur` avec étape | MANAGER | EN_ATTENTE → CHARGE | Aucune écriture collective | Toute autre étape demandée, ou prédécesseur différent |
| `updateConteneurToTransiteNonRenseigne` | MANAGER | CHARGE / TRANSITE → TRANSITE_NON_RENSEIGNE | Inchangées | Retour depuis un état ultérieur |
| `updateConteneurToTransiteDejaRenseigne` | MAGASINIER | TRANSITE_NON_RENSEIGNE → TRANSITE_DEJA_RENSEIGNE | Inchangées | Retour depuis un état ultérieur |
| `markConteneurAsRenseigne` / `validateConteneur` | MAGASINIER | EN_ATTENTE / CHARGE / TRANSITE / TRANSITE_NON_RENSEIGNE / TRANSITE_DEJA_RENSEIGNE → RENSEIGNE | TRANSITE et ses variantes → RENSEIGNE | ARRIVE, DEPOTAGE_EN_COURS, VERIFIER ou RANGE ne régressent pas |
| `markConteneurAsArrive` | MANAGER | TRANSITE et ses variantes / RENSEIGNE → ARRIVE | Mêmes prédécesseurs → ARRIVE | Pièce à un stade ultérieur, notamment RANGE, exclue |
| `orderDepotageForConteneur` | MANAGER | ARRIVE → DEPOTAGE_EN_COURS | ARRIVE → DEPOTAGE_EN_COURS | Autre prédécesseur exclu |
| `markConteneurAsDecharge` | MAGASINIER | DEPOTAGE_EN_COURS, sans changement d'étape du conteneur | DEPOTAGE_EN_COURS → DECHARGE | Autre prédécesseur exclu |
| `markConteneurAsVerifie` | MAGASINIER | DEPOTAGE_EN_COURS non vérifié → VERIFIER | DECHARGE / DEPOTAGE_EN_COURS → VERIFIER | Déjà vérifié ou pièce à un autre stade exclu |
| `PATCH /api/spare-parts` (conservé de V3) | MAGASINIER | Sans objet | VERIFIER, statut RETROUVE ou MODIFIE → RANGE | Emplacement absent, allocation ACTIVE ou transition concurrente refusés |

Les transitions vers `RENSEIGNE` conservent le parcours existant avant l'arrivée. Les écritures de commande sont également limitées à leurs prédécesseurs correspondants. La transaction évite un succès partiel lorsque le conteneur ne peut pas avancer. `markConteneurAsDecharge` garde le conteneur en `DEPOTAGE_EN_COURS`, comme le permet le schéma actuel qui ne possède pas de statut conteneur `DECHARGE`.

### Chemins d'écriture vérifiés

- `updateSparePart()` et `deleteSparePart()` protègent déjà les corrections ou suppressions directes de pièces `RANGE` ; les mouvements de stock métier ne sont pas supprimés.
- L'association à une référence officielle dans `associate-spare-parts.ts` et l'acceptation de proposition utilisent des mises à jour conditionnelles sur `pieceReferenceId: null`. Elles ne modifient pas les quantités et ne réassocient pas une pièce déjà référencée.
- La consommation validée dans `piece-consumption-validation.ts` est le chemin attendu de diminution comptable ; elle contrôle référence et état `RANGE` lors de l'écriture.
- Le calcul du stock réservable continue à exclure les pièces sans référence officielle, y compris lorsqu'elles sont `RANGE`.
- Les fonctions logistiques collectives modifiées ne changent ni quantité ni référence officielle.

## 3. Consultations et contrats TypeScript

Fichiers : `lib/actions/piece-stock-availability.ts` (enrichi) et `lib/actions/piece-operations-read.ts` (créé). Les signatures exportées sont `getPieceStockAvailability(orderId?: string)`, `listPieceOrders(page?: number)`, `getPieceOrderDetails(orderId: string)` et `getMyTeamPieceDetails(orderId: string)`. Ces alias TypeScript fournissent leurs **contrats de retour exacts et complets**, y compris les relations Prisma et les variantes d'échec, sans recopier des types susceptibles de diverger du code :

```ts
import {
  listPieceOrders, getPieceOrderDetails, getMyTeamPieceDetails,
} from "@/lib/actions/piece-operations-read";
import { getPieceStockAvailability } from "@/lib/actions/piece-stock-availability";

type StockResult = Awaited<ReturnType<typeof getPieceStockAvailability>>;
type OrdersResult = Awaited<ReturnType<typeof listPieceOrders>>;
type OrderDetailsResult = Awaited<ReturnType<typeof getPieceOrderDetails>>;
type TeamDetailsResult = Awaited<ReturnType<typeof getMyTeamPieceDetails>>;

type SuccessData<T> = T extends { success: true; data: infer D } ? D : never;
type StockData = SuccessData<StockResult>;
type OrderListData = SuccessData<OrdersResult>;
type OrderDetailsData = SuccessData<OrderDetailsResult>;
type TeamDetailsData = SuccessData<TeamDetailsResult>;
type PieceOrderSummary = OrderListData["normal"][number];
type PieceReservationDetails = OrderDetailsData["reservations"][number];
type TeamAllocation = TeamDetailsData["allocations"][number];
```

`StockData` contient `references` (id, code, nom, stock comptable, présence physique, restant réservé, stock libre), `unreferenced` (pièces physiques non reliées à une référence) et `order` (VIN, modèle, statut, lignes, besoins et manque), éventuellement `null`. `OrderListData` contient `normal`, `cancelled` et `page`. `PieceOrderSummary` contient `id`, `status`, `createdAt`, `vin`, `vinIsSnapshot`, `model`, `modelIsSnapshot`, `remaining`, `pendingReleases`, `pendingConsumption` et `needsRegularization`. Les identités d'ordre des lectures détaillées contiennent `id`, `status`, `vin`, `vinIsSnapshot`, `model` et `modelIsSnapshot`. Un champ historique absent provoque un repli sur la valeur actuelle, signalé par `vinIsSnapshot` ou `modelIsSnapshot` à `false` : ce repli **n'est pas une preuve historique**.

Chaque `PieceReservationDetails` inclut les champs de réservation Prisma, la référence (`id`, code, nom), les remises, toutes les allocations avec pièce physique et emplacement, les demandes de libération avec acteurs et dates, les déclarations et leurs lignes avec acteurs et dates, les mouvements avec source, allocations, acteur et date. Les calculs ajoutés sont `remaining`, `pendingRelease`, `pendingConsumption`, `engageable`, `unallocated`. Chaque allocation expose aussi `remaining`, `pendingConsumption`, `releasable`, `hasHandoff`. Les quantités calculées sont **indicatives** : les actions d'écriture refont leurs contrôles dans leur transaction.

`getMyTeamPieceDetails` limite les remises, allocations et lignes de déclaration aux équipes dont `chefUserId` est le compte connecté et `ordreMontageId` est l'ordre demandé. Les relations utilisateur dans les déclarations fournissent les auteurs, validateurs et annulateurs.

### Exemples d'appel (formes illustratives, non testées avec Clerk)

```ts
const stock = await getPieceStockAvailability(orderId); // CHEFUSINE ou MAGASINIER
const orders = await listPieceOrders(1);                  // CHEFUSINE ou MAGASINIER
const details = await getPieceOrderDetails(orderId);     // CHEFUSINE ou MAGASINIER
const team = await getMyTeamPieceDetails(orderId);      // CHEFEQUIPE, ses équipes seulement
```

```ts
// Exemple abrégé : résultat de listPieceOrders(1)
{
  success: true,
  data: {
    normal: [{ id: "ordre-1", status: "CREER", vin: "VIN-1", vinIsSnapshot: true,
      model: "Modèle A", modelIsSnapshot: true, remaining: 3,
      pendingReleases: 1, pendingConsumption: 0, needsRegularization: false }],
    cancelled: [{ id: "ordre-2", status: "ANNULE", vin: "VIN-2", vinIsSnapshot: true,
      model: "Modèle B", modelIsSnapshot: true, remaining: 2,
      pendingReleases: 0, pendingConsumption: 1, needsRegularization: true }],
    page: 1,
  },
}
```

Cet exemple omet `createdAt` et utilise des identifiants et libellés fictifs. `listPieceOrders` pagine par 50 ordres, puis les sépare entre normaux et annulés. Les ordres annulés sans réservation restent visibles.

## 4. Rôles et futures interfaces

| Interface future | Lectures disponibles |
| --- | --- |
| CHEFUSINE : stock et besoins de l'ordre | `getPieceStockAvailability(orderId)`, `getPieceOrderDetails(orderId)` |
| CHEFUSINE : suivi des ordres annulés et régularisation | `listPieceOrders(page)`, `getPieceOrderDetails(orderId)` |
| MAGASINIER : stock, réservations, lots et emplacements libérables | `getPieceStockAvailability(orderId)`, `getPieceOrderDetails(orderId)` |
| MAGASINIER : demandes et historique | `listPieceOrders(page)`, `getPieceOrderDetails(orderId)` |
| CHEFEQUIPE : remise, réception et déclarations de son équipe | `getMyTeamPieceDetails(orderId)` |

Toutes ces actions récupèrent l'identité Clerk côté serveur et exigent un utilisateur Prisma actif avec le rôle indiqué. Aucun rôle ni identifiant d'acteur reçu du navigateur ne sert de preuve. Les lectures utilisent `RepeatableRead` pour garder un instantané cohérent pendant leurs requêtes interdépendantes. Elles n'écrivent aucune donnée.

## 5. Fichiers et vérifications

Fichiers modifiés pendant V4 : `lib/actions/conteneur.ts`, `lib/actions/subcase.ts`, `lib/actions/piece-stock-availability.ts`. Fichier créé : `lib/actions/piece-operations-read.ts`. Le présent rapport est ajouté. Les autres modifications Git antérieures ont été préservées ; aucun front-end, schéma Prisma ou migration n'a été modifié pendant V4.

| Contrôle | Résultat |
| --- | --- |
| `npx prisma validate` | Code 0, schéma valide |
| `node --max-old-space-size=4096 node_modules/typescript/bin/tsc --noEmit --incremental false` | Code 0 |
| Six fichiers de tests ciblés US-CU-01 à US-CU-04 avec `node --test` | Code 0, **59 réussis, 0 échec** |
| `git diff --check` | Code 0, avertissements de conversion LF/CRLF sans erreur de diff |

Le rapport V3 avait lancé cinq fichiers et obtenu 56 tests. Le sixième, `tests/piece-regularization-status.test.cjs`, contient **trois tests** et n'était pas inclus dans sa commande. Avec les six fichiers, le total est 59, comme en V2. Aucun test ni assertion n'a été supprimé.

`prisma generate` n'a pas été relancé pendant V4 : le schéma Prisma n'a pas été modifié dans cette intervention et le client généré était déjà disponible pour la compilation. Aucune commande n'a consulté ou modifié Neon. Aucune migration, aucun `db push`, commit ou push n'a été effectué. Aucun fichier `.env` n'a été modifié.

## 6. Validation reportée et état Git

À la validation globale : exécuter les parcours avec des comptes Clerk de chaque rôle et des données dans PostgreSQL Docker local ; vérifier les transitions de conteneurs partiellement rangés, les ordres annulés, demandes et déclarations PENDING, les libérations et consommations concurrentes, les retours d'erreur et la présentation du front-end. Les tests purs et TypeScript ne remplacent pas ces scénarios.

État Git après V4 (`git status --short`) : 12 fichiers suivis modifiés (`app/api/spare-parts/route.ts`, `lib/actions/{conteneur,ordre-montage-history,ordre-montage,piece-allocation,piece-handoff,piece-reservation,subcase}.ts`, `lib/{check-montage-readiness,piece-quantity,team-order-guard}.ts`, `prisma/schema.prisma`) ; rapports V1 à V4, nouvelles actions de pièces, helpers, scripts SQL et tests encore non suivis. `git diff --stat` couvre 12 fichiers suivis, 352 insertions et 196 suppressions à l'échelle de l'arbre de travail ; les créations non suivies n'y figurent pas. Ces chiffres englobent les interventions précédentes et ne représentent pas uniquement V4. Aucun commit ni push n'a été réalisé.

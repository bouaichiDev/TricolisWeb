# Parité fonctionnelle : AppIndoor (Xamarin) → espace Dépôt de l'application mobile V2

Relevé du 2026-11-05, sur le dépôt au commit `a969da9`. Ce document compare, fonction par fonction, l'application d'entrepôt historique **AppIndoor** (Xamarin.Android) à l'**espace Dépôt** de l'application mobile Tricolis V2 (Expo) et à son backend Laravel. Aucun code n'a été modifié.

## 1. Sources et méthode

**Legacy (lecture seule)**

| Abréviation | Fichier | Contenu utilisé |
|---|---|---|
| AF | `Desktop/Files/indoor/APPFLOW.md` | Navigation de la partie Réception : 15 écrans, transitions `Fichier.cs:ligne` |
| AS | `Desktop/Files/indoor/APPFLOW_STATISTIQUES.md` | Compteurs d'Accueil et de réception |
| AP | `Desktop/Files/agentAI/AppIndoor_Actions_Procedures.md` (6 946 lignes, identique à la copie de `indoor/`) | Parties A à I : actions, procédures stockées, retours |
| ACR | `Desktop/Files/Plan/APPFLOW_CHARGEMENT_RETOURS_STATUS_TRANSITION.md` | Chargement et retours (statuts 29/31) de l'**application chauffeur React Native**, pas d'AppIndoor |

Les sources C# d'AppIndoor (`Desktop/Files/DUPERREX_Indoor/AppIndoor`) n'ont pas été ouvertes : AF et AP citent déjà le code ligne par ligne, et aucune ambiguïté ne restait. Le SQL des procédures n'est pas dans ces dépôts. AP marque donc « (déduit) » ce que fait chaque procédure, et ce document reprend ces déductions sans les vérifier.

**V2 (lecture seule)** : `TricolisWeb/mobile/src` (écrans, logique, routes), `TricolisWeb/app` (modules et gestionnaires d'opérations listés dans `config/mobile.php`), `TricolisWeb/docs/mobile` (`README.md`, `receptions-legacy-mapping.md`) et les plans `Project/Tricolis_Mobile/Phase_00` à `Phase_04`.

**Méthode.** Chaque statut V2 vient de la lecture du code : action, gestionnaire d'opération, écran, permission. Les commentaires n'ont pas servi de preuve. Les écrans legacy morts (AF §8, AP §0.5 : `AjouterDossier`, `ReceptionCamionOLD`, `_Reception`, `Reception_Preparation`, `ReceptionInventaire`, `CommandeExitBuckUp`, `Commande`, `PreparerCommande`, `PreparerPlans`, `DetailPlanold`) ne sont pas comptés comme des fonctions à reprendre.

**Chemins abrégés dans les tableaux**

| Préfixe | Chemin réel (racine `TricolisWeb/`) |
|---|---|
| `scr/` | `mobile/src/screens/depot/` |
| `dep/` | `mobile/src/depot/` |
| `rt/` | `mobile/src/app/depot/` (routes Expo Router) |
| `M/` | `app/Modules/` |
| `H/` | `app/Modules/Mobile/Sync/Handlers/` |
| `jt:` | test Jest sous `mobile/src/**/__tests__/` (chemin depuis `mobile/src/`) |
| `pt:` | test Pest sous `tests/` (chemin depuis `tests/`) |

**Statuts**

- **Implémenté** : la fonction existe dans l'espace Dépôt avec un comportement équivalent ou meilleur, sous la forme V2.
- **Partiel** : une partie existe, ou elle n'existe qu'au back-office, ou une règle du legacy manque.
- **Absent** : rien dans l'espace Dépôt ni dans le backend qui la porterait. Ces écarts sont compatibles avec le modèle V2.
- **Incompatible par conception** : le legacy le faisait, mais la V2 l'interdit volontairement (§2).

## 2. Règles V2 qui cadrent la comparaison

Les règles suivantes sont des **décisions**, pas des écarts. Aucune ligne de la matrice ne les compte comme un manque.

1. Les réceptions IKEA, Schmidt et des autres intégrations, avec leurs commandes et leurs colis, **naissent de l'import**, avant le constat physique au dépôt : `M/Receptions/Actions/LinkOrderToReception.php`, appelé par `M/Integrations/Actions/ImportedOrderWriter.php`.
2. Un scan de constat **ne crée jamais** une réception, un colis ou un lien. `M/Receptions/Actions/CheckReceptionPackage.php` refuse un code hors réception (« Ce colis n'appartient pas à cette réception »), sans dire à qui il appartient. Le contrôleur `ReceptionController` le répète : « Aucune création : l'import crée ».
3. Toute création exceptionnelle doit être **distincte du flux de constat, soumise à permission et auditée**. Aucune n'existe aujourd'hui (§5).
4. Clôturer une réception n'est **pas** une entrée en stock : aucun `StockMovement` (`CloseReception.php`). Le rangement est un geste séparé (`package.store`).
5. La V2 travaille **hors ligne d'abord**. Chaque geste devient une opération de la file d'envoi (outbox). Le serveur la juge sur la version vue (`expectedVersion`). Une version périmée produit un conflit (409), jamais un écrasement.

## 3. Synthèse

**62 fonctions legacy** recensées (écrans atteignables uniquement) :

| Statut | Nombre | Fonctions |
|---|---|---|
| Implémenté | 12 | A2, A3, A4, B1, B2, B4, C1, E1, G1, H2, I2, I4 |
| Partiel | 15 | A1, A5, B3, B5, B8, B11, B15, D1, E3, E6, F5, G4, H1, H3, I1 |
| Absent | 26 | B9, B10, B13, B14, C3, C4, C6, C8, C10, D2, D3, E2, E4, E5, F1, F2, F3, F4, G2, G3, I3, I5, I6, J1, J2, J3 |
| Incompatible par conception | 9 | B6, B7, B12, B16, C2, C5, C7, C9, C11 |

Ce qui ressort :

- La V2 couvre bien la **réception camion par colis** (constat, manquant, endommagé, conflit, hors ligne), le **rangement** et la **préparation de tournée**.
- Toute la **réception marchandise** par article (UR/UC/UV, palettes, quantités) manque, comme l'**inventaire**, l'**expédition inter-agences**, la **récupération client** et les **commandes de sortie**.
- La **clôture forcée** a perdu sa signature et n'exige aucune justification.

### État au 2026-11-13 (commits `8890525`, `c27e13b`, `8ceb217`)

La matrice ci-dessous décrit l'état **avant** implémentation. Onze écarts ont depuis été comblés ; pour 3, 4, 8 et 13, les options recommandées de la section 5 ont été retenues :

| Écart | Fonctions | Nouveau statut | Ce qui a été fait |
|---|---|---|---|
| 1 | H3 | Implémenté | Clôture partielle avec motif obligatoire, signature (`ui/SignaturePad`) et droit distinct `receptions.close_partial` ; audit du nombre de colis non constatés |
| 2 | C6 | Implémenté | Code inconnu → signalement `reception_exceptions` (opération `reception.exception.report`), visible hors ligne, traité au back-office (`receptions.resolve_exceptions`), audité. **Aucun colis ni réception créé.** |
| 3 | D3 | Implémenté (anomalie) | Un constat « endommagé » ouvre automatiquement, dans la transaction du constat, une anomalie « endommagé » par `OpenPackageAnomaly` (`ReceptionDamageAnomaly`), source `reception` (la colonne `package_anomalies.source` est un `varchar(16)` : aucune migration), motif « Constat de réception N° : cause. commentaire », dépôt de la réception. Idempotente par colis et type : opération rejouée ou colis reconstaté → l'anomalie ouverte est reprise. Aussi pour le constat du back-office. Un « manquant » n'en ouvre pas (jamais reçu, la clôture partielle le trace). Aucun mouvement de stock comptable. Ligne servie avec `anomaly` (anomalie non résolue du colis) ; l'appareil annonce l'anomalie à l'envoi. Pas de réclamation depuis le dépôt (hors périmètre) |
| 4 | C3, C4, C8, C10 | Implémenté (back-office) | Trois gestes distincts du scan, chacun son droit (`receptions.create_exceptional`, `packages.create_exceptional`, `packages.link_order_exceptional`), motif obligatoire, trace dans la table nouvelle `exceptional_creations` (transport entrant compris, sans `ALTER`) et audit dédié. Colis rattaché à une commande existante (pas de commande « à identifier ») ; un colis inconnu signalé se résout dans la même transaction. Rien au terminal. Voir `docs/receptions/creations-exceptionnelles.md` |
| 5 | B3, B11, E6 | Implémenté | Vue par commande dans la réception (`ReceptionOrders`) |
| 6 | D1, D2 | Implémenté | Photos multiples et consultation sur l'appareil (`PackagePhotos`, `GET packages/{id}/photos`) |
| 7 | H1 | Implémenté | Bilan de clôture : colis reçus non rangés, pour information (la clôture n'exige pas le rangement) |
| 8 | B8 | Implémenté (sans « refusé ») | Référentiel `receptions.damage_causes` (Écrasé, Déchiré ou ouvert, Mouillé, Percé, Contenu manquant, Autre), servi à l'appareil (`settings.receptions.damageCauses`). `causeCode` obligatoire sur `reception.package.check` endommagé, code inconnu refusé ; proposé aussi au constat du back-office (`GET receptions/damage-causes`). Commentaire obligatoire pour « Autre » ou sans cause. Stockage sans `ALTER` : audit `reception_package.checked` (`causeCode`, `anomalyId`) et motif de l'anomalie. Pas d'état « refusé » |
| 11 | A5 | Implémenté | `entryMode` (scanner, caméra, saisie) sur constat, rangement et préparation, reporté à l'audit |
| 12 | I1 | Implémenté | Recherche dans la liste des tournées du dépôt |
| 13 | B15 | Implémenté (statut) | Statut `temporary` « Temporaire » du référentiel `stock_location`, semé par `StatusSeeder` (idempotent, rejoué par `ProductionSeeder`), ajouté à `mobile.depot.storable_location_statuses` ; `mobile.depot.temporary_location_statuses` le signale. L'emplacement servi porte son `status` ; l'écran Ranger montre le badge « Temporaire » (libellé du référentiel). Inactif ou bloqué : toujours refusé. Pas de bouton « Ranger » dans la fiche de constat |

Restent soumis à décision métier : 9 (fin de préparation, quai), 10 (imprimante), 14 à 19 (récupération client, inventaire,
réception marchandise et unités UV/UC/UR, commandes de sortie, expédition inter-agences, regroupement). Hors périmètre
retenu : réclamation depuis le dépôt (écart 3), état « refusé » (écart 8).

## 4. Matrice de parité

### A. Accueil, choix du dépôt, scan transversal

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| A1 | Tableau de bord `Accueil` : 6 tuiles (Réception, Préparation, Récupération client, Inventaire, Gestion expédition, colis inconnus), popups Transports/Marchandise et Tournée/Commande, bouton Actualiser (AP Partie A §1.5 ; AS §4.1, `_NewInDoor_Accueil_Details`) | Accueil du dépôt : réceptions ouvertes et colis à constater, tournées à préparer, retours à traiter, anomalies par domaine, état de synchro, accès Stock et Ranger | `scr/DepotDashboard.tsx`, `dep/dashboard/summary.ts`, `dep/dashboard/useDepotSummary.ts`, `rt/index.tsx` | Partiel | Compteurs calculés sur l'appareil, sans aller-retour serveur dédié. Une tuile n'apparaît que si la permission l'ouvre. Pas de compteurs Marchandise, Commande, Récupération, Inventaire, Expédition ni colis inconnus, faute de fonctions. Les retours de tournée sont une tuile nouvelle. | Ajouter les tuiles au fil des fonctions de §5 ; compteur « exceptions de réception » quand l'écart 2 existe | jt: `depot/__tests__/dashboardSummary.test.ts`, `screens/depot/__tests__/DepotDashboard.test.tsx` |
| A2 | Choix du dépôt de travail `Depot` (liste ou QR) (AP Partie A §1.4) | Sélecteur de dépôt parmi ceux du compte (`depot_users`) | `scr/DepotPicker.tsx`, `M/Receptions/Services/DepotAccess.php` | Implémenté | Pas de scan QR. Le périmètre est revérifié côté serveur à chaque opération (hors périmètre : 404). Le legacy écrasait `agenceID` à chaque Accueil. | Aucune (QR facultatif) | jt: `depot/__tests__/access.test.ts` ; pt: `Feature/Api/V1/Receptions/ReceptionApiTest.php` |
| A3 | Scan d'un n° de package dans la liste `Reception` : ouverture directe de sa réception (AF §4, `Reception.cs:183`) | Scanner global : il identifie le code (emplacement, colis, réception, tournée, retour) et propose ou ouvre le bon écran, sans rien écrire | `scr/DepotScanScreen.tsx`, `dep/scan/lookup.ts`, `dep/scan/orient.ts`, `rt/scan.tsx` | Implémenté | Plus large que le legacy : il couvre aussi rangement, préparation et retours. Un code ambigu mène à une recherche. Un colis déjà dans un camion est signalé. | Aucune | jt: `depot/__tests__/scanLookup.test.ts`, `depot/__tests__/scanOrient.test.ts`, `screens/depot/__tests__/DepotScanScreen.test.tsx` |
| A4 | Mode hors ligne `ReceptionCamionOffLine` (SQLite + `GlobSynchronization`), menu « OnLine » non persistant (AF §4 ; AP Partie C) | Hors ligne permanent : cache SQLite, outbox idempotente, synchro au retour du réseau | `mobile/src/offline/*`, `mobile/src/sync/*`, `dep/receptions/commands.ts`, `M/Mobile/Sync/ApplyOperations.php` | Implémenté | Un seul mode, pas d'interrupteur. Rien n'est confirmé localement : l'écran superpose l'état serveur et les constats en attente. Le legacy perdait des messages et désynchronisait sa file (AP §0.6). | Aucune | jt: `depot/__tests__/receptionRecovery.test.ts`, `offline/__tests__/closingBatch.test.ts` ; pt: `Feature/Mobile/SyncChainTest.php`, `Feature/Mobile/Receptions/CheckOperationTest.php` |
| A5 | Bascule clavier/scan `Btnclavier` : `Configs.ModeSaisi` SCAN/MAN, joint à l'auteur de chaque action (AP Partie B, « Actions sans appel serveur ») | Champ de scan avec saisie au clavier possible | `scr/ScanField.tsx`, `scr/ScanDock.tsx` | Partiel | La saisie manuelle existe, mais le serveur ne sait pas si le code a été scanné ou tapé : l'audit ne garde que l'utilisateur. | Ajouter `entryMode` (`scan`/`manual`) aux charges utiles des opérations de constat, de rangement et de préparation, et le reporter dans l'audit (écart 11) | aucun |

### B. Réception camion (transports)

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| B1 | Liste des réceptions en deux onglets « ouverte » (`Etat 0`) et « en attente » (`Etat -1`), recherche par n° (AF §4 ; AP Partie D « Écran Reception », `_NewInDoor_reception_Liste`) | Liste des réceptions du dépôt, recherche par numéro ou client (`IKEA-45879`, `ikea 45879`), statut et progression | `scr/ReceptionListScreen.tsx`, `dep/receptions/repository.ts`, `dep/receptions/useReceptions.ts`, `rt/receptions/index.tsx`, `M/Mobile/Sync/DepotReceptions.php` | Implémenté | Statuts du référentiel : `expected`, `in_progress`, `partial`, `closed`. Numéro unique par (organisation, client, numéro), plus un index global. Pas d'onglets mais un badge de statut. | Aucune | jt: `depot/__tests__/receptions.test.ts`, `depot/__tests__/receptionSelectors.test.ts` ; pt: `Feature/Api/V1/Receptions/ReceptionApiTest.php` |
| B2 | Scan d'un package en mode Packages : `_NewInDoor_Reception_Package_Scan`, statut 30 « reçu » (AP Partie B « Scan d'un package ») | Constat d'un colis attendu : scan rapide « reçu, intact », ou fiche (reçu ou manquant, intact ou endommagé, commentaire, photo). Opération `reception.package.check`. | `scr/ReceptionDetailScreen.tsx`, `scr/useReceptionScan.ts`, `scr/CheckPackageSheet.tsx`, `dep/receptions/commands.ts`, `H/CheckReceptionPackageHandler.php`, `M/Receptions/Actions/CheckReceptionPackage.php` | Implémenté | Présence et état sont séparés, alors que le legacy ne connaissait que « scanné ». Le colis **manquant** se déclare. Un double scan ne réécrit rien. Un constat déjà fait ne s'écrase pas (conflit). Le premier constat passe la réception « en cours ». Audit `reception_package.checked`. | Aucune | jt: `screens/depot/__tests__/ReceptionFastScan.test.tsx`, `screens/depot/__tests__/ReceptionDetailScreen.test.tsx` ; pt: `Feature/Receptions/CheckReceptionPackageTest.php`, `Feature/Mobile/Receptions/CheckOperationTest.php` |
| B3 | Compteurs « P: x/y » et « A: x/y » du dossier et de la réception, colis inconnus, menu « Active statistic » (AS §4.2, `_InDoor_Reception_Statistic`) | Barre de progression (constatés/total), badges « en attente d'envoi » et « conflits » | `scr/ReceptionDetailScreen.tsx`, `dep/receptions/overlay.ts` (`Progress`) | Partiel | Compte uniquement les colis de la réception. Rien par commande (dossier), rien sur les articles, pas de compteur d'inconnus. Le calcul est local et gratuit, là où le legacy payait 735 ms et 102 sous-requêtes. | Servir le n° de commande des colis et afficher la progression par commande (écart 5) | jt: `depot/__tests__/receptionSelectors.test.ts` |
| B4 | Liste des packages de la réception, filtres « à réceptionner / réceptionné / tout » (AP Partie B « Afficher / masquer les packages de la réception ») | Liste des colis avec filtres « tous / à faire / problèmes » | `scr/ReceptionDetailScreen.tsx`, `scr/PackageRow.tsx`, `dep/receptions/selectors.ts` | Implémenté | Le filtre « problèmes » regroupe manquants, endommagés et conflits. Pas de filtre Colis/Insert, une notion legacy. | Aucune | jt: `depot/__tests__/receptionSelectors.test.ts` |
| B5 | Package présent dans plusieurs dossiers (Error 3) : liste de choix puis nouveau scan avec `Scane=1` (AP Partie B) | Un code porté par plusieurs colis du dépôt mène à une recherche. Dans une réception, le constat vise l'identifiant du lien. | `dep/scan/orient.ts` (`ambiguous`), `scr/PackageSearchScreen.tsx`, `H/StorePackageHandler.php` (refus « Plusieurs colis portent ce code ») | Partiel | Pas de choix au fil du scan dans la réception : `findByBarcode` prend le premier colis qui correspond. | Proposer le choix quand deux liens de la même réception partagent un code-barres | jt: `depot/__tests__/scanOrient.test.ts` |
| B6 | Package d'une autre réception ou hors réception (Error 5/16) : « Confirmer » le rattache à la réception courante (AP Partie B) | Refus « hors réception », sans nommer la réception d'origine. Le scanner global oriente vers la bonne réception. | `scr/useReceptionScan.ts`, `CheckReceptionPackage.php` | Incompatible par conception | Le constat ne déplace ni ne crée de lien (§2.2) | Aucune. Le cas réel passe par l'exception de l'écart 2. | pt: `Feature/Receptions/CheckReceptionPackageTest.php` |
| B7 | Confirmation forcée malgré le statut (Error 6, `Scane=3`), conflit client (Error 10) (AP Partie B) | Version vue et conflit 409 : la carte montre l'état serveur et l'état proposé, l'agent garde l'un ou reconstate | `dep/receptions/commands.ts` (`keepServerValue`), `scr/PackageRow.tsx` | Incompatible par conception | Plus de « forcer » un statut : on tranche le conflit en connaissance de cause | Aucune | jt: `depot/__tests__/receptions.test.ts` ; pt: `Feature/Mobile/Receptions/CheckOperationTest.php` |
| B8 | Package refusé ou endommagé, avec cause choisie dans `TypeItems_List` (`refus`, `DamagedCDU`) (AP Partie B « Déclarer un package refusé / endommagé ») | État « endommagé » avec commentaire obligatoire et photo facultative | `scr/CheckPackageSheet.tsx`, `CheckReceptionPackage.php` (`guardCoherence`) | Partiel | Pas de « refusé » (colis présent mais non accepté). Pas de liste de causes, seulement du texte libre. Dans le legacy, la cause choisie n'était en fait jamais transmise (AP §0.6). | Référentiel de causes et code de cause dans le constat (écart 8, décision) | pt: `Feature/Receptions/CheckReceptionPackageTest.php` |
| B9 | Mode Articles : scan d'un article dans le package, vérification (`_InDoor_Scanne_Article_Verification`) ou composition (`_InDoor_Scanne_Article_Composition`), quantités (AP Partie B « Scan d'un article ») | Aucun. Le constat se fait au colis. La fiche colis affiche son contenu. | — | Absent | `ReceptionItemsSUP` n'est pas repris (`receptions-legacy-mapping.md`, BLOCKED_DESIGN_DECISION) | Lié à la réception marchandise (écart 16) | aucun |
| B10 | Mode Colis : scan d'un item `OTID+100+position` (`_AppInDoor_Scanne_Item_Agence`) (AP Partie B) | Aucun | — | Absent | La V2 ne connaît que des colis, éventuellement imbriqués (`packages.parent_package_id`), pas d'items numérotés | Aucune si les items deviennent des colis enfants à l'import, sinon décision | aucun |
| B11 | Mode Dossier : scan du N° BL, sélection du dossier, packages et articles du dossier, « Vider le dossier » (AP Partie B « Scan d'un dossier », `_InDoor_GET_OT_NOBL`) | Recherche de colis par n° de commande, dans l'écran Stock seulement | `scr/PackageSearchScreen.tsx`, `dep/stock/repository.ts` (`search`) | Partiel | Le détail de réception ne sait pas à quelle commande appartient chaque colis : `ReceptionRows` ne sert pas le n° de commande | Servir `order.number` sur les colis de réception, puis filtrer ou grouper par commande (écart 5) | jt: `depot/__tests__/stock.test.ts` |
| B12 | Mode Commande : scan d'un package de commande (`_NewInDoor_Reception_Commande_Scan`) (AP Partie B) | Fusionné dans le constat unique : tout colis appartient à une commande | — | Incompatible par conception | Un seul geste de constat, quel que soit le type de commande | Aucune | — |
| B13 | Composition : colis rattachés à un package principal (icône, Error 11, `_NewInDoor_Reception_Package_Composition_list_new`) (AP Partie B) | Hiérarchie de colis en lecture (`parent_package_id`, posée par l'import). Aucun geste de regroupement. | `M/Packages/Models/Package.php`, `M/Packages/Services/PackageHierarchyGuard.php` | Absent | Regroupement et reconditionnement listés BLOCKED_DESIGN_DECISION (`docs/mobile/README.md`, « Décisions ouvertes ») | Écart 19 (décision) | aucun |
| B14 | Shipment : lier le ou les packages suivants à un n° de shipment (`_AppInDoor_ListePackage`, `INDOORSQL_shipmentPackage_Update`) (AP Partie B) | Aucun | — | Absent | Pas de notion de shipment en V2 | Écart 19 (décision) | aucun |
| B15 | Scan d'un emplacement pendant la réception, temporaire `#…` ou définitif (`_AppInDoor_ScanEmplacementPackage_Agence`) (AP Partie B « Scan d'un emplacement ») | Geste séparé « Ranger » : un colis reçu est au dépôt et se range. Le scanner global propose le rangement. | `scr/StoreScreen.tsx`, `dep/stock/commands.ts`, `H/StorePackageHandler.php` | Partiel | Pas d'emplacement temporaire : seuls les emplacements de statut `active` sont acceptés (`mobile.depot.storable_location_statuses`). Il faut quitter la réception pour ranger. | Option « ranger » depuis le colis constaté. Statut d'emplacement temporaire si le métier le veut (écart 13). | jt: `screens/depot/__tests__/StoreAndTourFlows.test.tsx` ; pt: `Feature/Mobile/Depot/StoreOperationTest.php` |
| B16 | « Liste autorisation » par client : ajout catalogue, composition, inconnus acceptés, selon le préfixe `CodeClient` `01-`/`02-` (AP Partie B, extras) | Aucun réglage par client | — | Incompatible par conception | « Inconnus acceptés » contredit §2.2. Les autres options suivent B13 et C11. | Aucune | — |

### C. Réceptions importées, créations manuelles, colis inconnus, association au dossier

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| C1 | Réceptions importées (`Import_addReception`, `Source = Import`, onglet « en attente ») (`receptions-legacy-mapping.md`) | Réception et liens colis créés par l'import de commande (`receptionNumber`), plusieurs commandes du même client par numéro, ré-import refusé après un constat | `M/Receptions/Actions/LinkOrderToReception.php`, `M/Integrations/Actions/ImportedOrderWriter.php` | Implémenté | Sans numéro ou sans dépôt, aucune réception n'est créée, et l'import ne le signale pas | Avertir dans le résumé d'import (décision ouverte du README) | pt: `Feature/Receptions/ImportReceptionTest.php`, `Feature/Receptions/ReceptionIntegrityTest.php`, `Feature/Mobile/ImportVisibilityTest.php` |
| C2 | `AjouterReception` : créer une réception au dépôt (n° facultatif, client, fournisseur, camion, chauffeur), `_NewInDoor_Reception_Save`, puis ouverture immédiate (AF §4 ; AP Partie D) | Aucune création au dépôt | — | Incompatible par conception | §2.1 : la réception naît de l'import | Aucune pour le flux standard | — |
| C3 | Réception manuelle **exceptionnelle**, pour un transport non annoncé (cas réel que C2 couvrait) | Aucun | — | Absent | Aucun chemin distinct, soumis à permission et audité | Écart 4 (décision) | aucun |
| C4 | Données du transport entrant : matricule camion, chauffeur, fournisseur (`AjouterReception`) | Aucune | — | Absent | Non modélisé (`receptions-legacy-mapping.md`) | Écart 4 (décision) | aucun |
| C5 | Package inconnu (Error 1) : « Réceptionner » le crée, avec photo (`AjouterPackage`, `_AppInDoor_AddPackage_V2_Optimiser`), case « plusieurs inconnus vont suivre » (AP Partie B ; AP Partie G) | Refus : « Colis inconnu », non créé | `scr/useReceptionScan.ts`, `CheckReceptionPackage.php` | Incompatible par conception | §2.2. La V2 ne crée pas le colis. | Aucune | jt: `screens/depot/__tests__/ReceptionDetailScreen.test.tsx` |
| C6 | Trace d'un colis inconnu (`PNumInconnu`, compteur `Info_PackNotOTID`) | Un message rouge à l'écran. Rien n'est enregistré ni remonté. | `scr/useReceptionScan.ts` | Absent | Le plan Phase 00 demande d'« afficher une exception à traiter » : l'information se perd quand l'agent quitte l'écran | Écart 2 | aucun |
| C7 | Nouveau package « + » (numéro généré, étiquette, `_NewInDoor_Reception_Package_Save`) et lot de N étiquettes vierges (`_InDoor_GetImpression_Etiquette`) (AP Partie B ; AP Partie C) | Aucun | — | Incompatible par conception | §2.2 dans le flux de constat | Aucune pour le flux standard | — |
| C8 | Création **exceptionnelle** d'un colis (colis physique sans fiche) | Aucune | — | Absent | « Création de colis depuis l'application : BLOCKED_DESIGN_DECISION » (README) | Écart 4 (décision) | aucun |
| C9 | Joindre un package au dossier (Error 7/9, `INDOORSQL_LIERPACK_DOSSIER(INC)`, mode continu « plusieurs ») (AP Partie B) | Aucun lien posé au constat | — | Incompatible par conception | §2.2 : le constat ne crée pas de lien colis ↔ commande | Aucune pour le flux standard | — |
| C10 | Association **exceptionnelle** d'un colis à une commande (colis importé sans commande juste, ou inconnu identifié ensuite) | Aucune | — | Absent | Aucun geste au back-office non plus | Écart 4 (décision) | aucun |
| C11 | Article inconnu : photo et création d'article (`AjouterArticle`, qui plante en pratique, AF §7 risque 2) ; ajout au catalogue client (`AjouterArticleCatalogue`) | Catalogue client géré au back-office | `M/Catalogs/Models/CustomerCatalogItem.php` | Incompatible par conception | Le terminal ne modifie pas le référentiel client | Aucune | — |

### D. Photos, réclamations, anomalies

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| D1 | `Camera` : une ou plusieurs photos de l'élément sélectionné (package, article, colis, dossier, palette UR), `InDoor_Add_FileUploads` (AP Partie G « Écran Camera ») | Une photo par constat de réception (`reception.package.photo`) et par fiche de préparation (`tour.package.photo`), envoyée par `sync/media` et rattachée par empreinte | `scr/PhotoCapture.tsx`, `scr/CheckPackageSheet.tsx`, `scr/PrepareLineSheet.tsx`, `H/ReceptionPhotoHandler.php`, `H/PreparePhotoHandler.php` | Partiel | Une seule photo, attachée à un constat. Pas de photo hors constat, ni de photo d'une commande ou de la réception. Le legacy envoyait l'ID de réception à « -1 » (AF §4). | Plusieurs photos par constat, photo libre d'un colis (écart 6) | pt: `Feature/Mobile/Receptions/CloseAndPhotoOperationTest.php`, `Feature/Mobile/Depot/PreparePhotoTest.php` |
| D2 | Consulter les photos d'un dossier ou d'un package (`Upload.GetFiles`, `DownloadFile`) (AP Partie B « Voir les photos du dossier ») | Aucune consultation sur l'appareil | — | Absent | Les photos ne se voient qu'au back-office | Écart 6 | aucun |
| D3 | `Reclamation` : cause (`INDOORSQL_RemplirCause`), remarque, photos, nombre d'articles et fournisseur, sur package, article, colis ou dossier (`_AppInDoor_Insert_Reclamation_V2_Optimiser`) (AP Partie G) | Aucune réclamation depuis le dépôt. Le chauffeur en a une (`tour.claim.create`, qui exige un service de tournée), le back-office aussi (`M/Claims`). Un constat « endommagé » n'ouvre pas d'anomalie (`OpenPackageAnomaly` n'est appelé que par le retour, la réapparition et le back-office). | `H/ClaimHandler.php`, `M/Claims/Actions/CreateClaimAction.php`, `M/PackageAnomalies/Actions/OpenPackageAnomaly.php` | Absent | Le dommage constaté reste un commentaire sur le lien de réception, sans suite ni responsable | Écart 3 | pt (voisins) : `Feature/Mobile/Driver/ClaimOperationTest.php`, `Feature/PackageAnomalies/ManualAndNoteTest.php` |

### E. Placement, palettes, articles

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| E1 | `PlacerPackage` et `PlacerMarchandise` (mode Package) : scanner un package de transport, puis l'emplacement définitif ; `#` refusé, autre dépôt refusé (Error -4) (AF §5 ; AP Partie F) | « Ranger » : emplacement puis colis enchaînés, `package.store`, emplacement vu (`expectedLocationId`), conflit si le colis a bougé entre-temps. Audit `package.stored` (de → vers). | `scr/StoreScreen.tsx`, `dep/stock/commands.ts`, `rt/store.tsx`, `H/StorePackageHandler.php`, `M/Packages/Actions/StorePackageAtLocation.php`, `M/Mobile/Sync/DepotLocations.php` | Implémenté | Ordre inverse (l'emplacement d'abord), plusieurs colis d'affilée. Déplacer, c'est re-ranger. Colis de plusieurs dossiers : refus et choix dans la liste. Un colis encore attendu ou manquant n'est pas au dépôt et ne se range pas. | Aucune | jt: `depot/__tests__/stock.test.ts`, `screens/depot/__tests__/StockScreens.test.tsx` ; pt: `Feature/Mobile/Depot/StoreOperationTest.php`, `Feature/Mobile/Depot/DepotStockFeedTest.php` |
| E2 | Placer une palette de stock `+UR…` sur un emplacement (`_NewInDoor_Scanne_Source` avec `Emplacement`) (AP Partie F « Placer la palette de stock ») | Aucun | — | Absent | Pas d'unité logistique UR en V2 | Écart 16 (décision) | aucun |
| E3 | `PlacerMarchandise` mode Article : déplacer des articles d'une palette source vers une palette destinataire (`_NewAppInDoor_PlacerMarchandise_Article_Placer` CHECK puis MOVE) (AP Partie F) | Mouvement de stock d'un article d'un emplacement source vers un emplacement destination, au **back-office** seulement | `M/Stock/Actions/CreateStockMovementAction.php`, `M/Stock/Models/StockBalance.php` | Partiel | Pas de geste mobile, pas de palette (emplacement à la place) | Geste mobile de transfert d'article, après l'écart 16 | aucun |
| E4 | Créer ou supprimer une palette source UR (`unit_ur_create`, `unit_ur_delete`) (AP Partie D « ArticleConfirmer ») | Aucun | — | Absent | — | Écart 16 (décision) | aucun |
| E5 | Retirer une unité d'article d'un package (`_AppInDoor_Update_OT_packages_OrderLines_V2_Optimiser`) (AP Partie F, composant `Article_ListViewAdapter`) | Aucun | — | Absent | Reconditionnement BLOCKED_DESIGN_DECISION | Écart 19 (décision) | aucun |
| E6 | Consulter les packages d'un dossier et les articles d'un package (`_InDoor_ListePackage`, `_NewInDoor_Article_list`) (AP Partie B ; AP Partie F) | Fiche colis : commande, client, réception, emplacement, type, poids, contenu (articles et quantités) | `scr/PackageDetailScreen.tsx`, `rt/packages/[id].tsx`, `M/Mobile/Sync/PackageRows.php` | Partiel | Pas de liste « colis de cette commande » | Lien de la fiche colis vers les colis de la même commande (écart 5) | jt: `screens/depot/__tests__/StockScreens.test.tsx` |

### F. Réception marchandise (par article, unités UV/UC/UR)

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| F1 | `ReceptionMarchandise` : liste des réceptions marchandise, recherche par référence (AF §6) | Aucun | — | Absent | La V2 ne réceptionne qu'au colis | Écart 16 (décision) | aucun |
| F2 | `ReceptionConfirmer` : articles attendus, quantité validée/attendue, unités disponibles, ouverture automatique s'il n'en reste qu'un (`reception_unvalidate_get`) (AF §6 ; AP Partie D) | Aucun | — | Absent | — | Écart 16 | aucun |
| F3 | `ArticleConfirmer` : choix du mode UR/UC/UV, scan de la palette source, des unités, de l'emplacement ; quantité non valide acceptée (code 4) ; article d'une autre ligne (code 3) (`_NewInDoor_Scanne_Source`, `unit_uv_list`) (AP Partie D) | Aucun | — | Absent | — | Écart 16 | aucun |
| F4 | Unités UV (vente), UC (conditionnement), UR (regroupement ou palette) (`types_list 'cdutypes'`) (AP §0.2) | Aucune. `CustomerCatalogItem` n'a ni unité ni facteur de conversion. | `M/Catalogs/Models/CustomerCatalogItem.php` | Absent | Modèle à créer | Écart 16 (décision : tables nouvelles liées au catalogue et au stock) | aucun |
| F5 | Quantités attendues et confirmées (`Quantity_valider/qty`, `qteUV/quantity`) | Au colis : total, reçus, manquants, endommagés, restants. Rien en quantité d'article. | `dep/receptions/overlay.ts`, `scr/CloseReceptionSheet.tsx` | Partiel | La quantité d'article reçue n'est pas mesurée | Écart 16 | jt: `depot/__tests__/receptionSelectors.test.ts` |

### G. Impression d'étiquettes

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| G1 | Réimprimer l'étiquette d'un package depuis les listes (`check_Package_Imprime`, `Printer.ImprimeEtiquette`, `INDOORSQL_getConfig` + HTTP) (AP Partie A « Printer ») | « Réimprimer l'étiquette » depuis la fiche colis : PDF 100 × 150 mm (Code 128) téléchargé puis impression système. Audit `package.label_printed`. Permission `packages.store`. | `scr/PackageDetailScreen.tsx`, `mobile/src/runtime/labels.ts`, `M/Packages/Labels/PackageLabel.php`, `M/Packages/Labels/ZplLabel.php`, `M/Packages/Labels/Code128.php` | Implémenté | En ligne seulement. Pas d'impression par lot. Les anomalies legacy (liste `Printers` au lieu de `Printer`, n² impressions) ont disparu. | Aucune | jt: `screens/depot/__tests__/StockScreens.test.tsx` ; pt: `Feature/Mobile/Depot/LabelTest.php`, `Unit/Packages/ZplLabelTest.php` |
| G2 | Étiquettes de palette UR et d'article UV (`URL_PRINT_CDU`, `URL_PRINT_UV`) (AP Partie D « ArticleConfirmer ») | Aucune | — | Absent | Liées à F4 | Écart 16 | aucun |
| G3 | Réimprimer les étiquettes colis (items) d'un article (`_NewInDoor_Article_List_ID_Items`, `URL_PRINT_ITEM`) (AP Partie F) | Aucune | — | Absent | Pas d'items (B10) | Suit B10 | aucun |
| G4 | Choix de l'imprimante par défaut (`getTemplate 'ItemPrint'`), ZPL direct ou mode « Print PDF » avec dimensions (`INDOORSQL_TemplateGet`, `Template_save`) (AP Partie A) | Dialogue d'impression du système. Le ZPL est servi (`format=zpl`) mais l'application ne l'utilise pas. | `mobile/src/runtime/labels.ts`, `M/Packages/Labels/ZplLabel.php` | Partiel | Pas d'imprimante mémorisée, pas d'impression ZPL directe : « modèle d'imprimante à confirmer » (README) | Écart 10 (décision matérielle) | pt: `Unit/Packages/ZplLabelTest.php` |

### H. Clôture de réception

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| H1 | « Fin réception » : bilan `_InDoor_ClotureReception` Action 0 (reçus/attendus, placés, non stockés, liste des non réceptionnés) (AP Partie B « Fin de réception ») | Fiche de clôture : nombre de colis sans constat. Filtre « à faire » sur la liste. | `scr/CloseReceptionSheet.tsx`, `dep/receptions/selectors.ts` (`remainingCount`) | Partiel | Le bilan ne dit ni combien de colis sont **rangés**, ni combien restent à ranger | Ajouter « rangés / à ranger » au bilan (écart 7) | jt: `screens/depot/__tests__/ReceptionDetailScreen.test.tsx` |
| H2 | Clôture normale « Clôturer », visible seulement si `TOTAL_PACKAGE_NoStock == 0` (`_InDoor_ClotureReception` Action 1) (AP Partie B) | Clôture complète `reception.close` (`partial=false`) : refusée tant qu'un colis reste attendu. Statut `closed`, audit `reception.closed`. Version vue, conflit si la réception a changé. | `scr/CloseReceptionSheet.tsx`, `dep/receptions/commands.ts` (`close`), `H/CloseReceptionHandler.php`, `M/Receptions/Actions/CloseReception.php` | Implémenté | Condition différente : en V2, « tout constaté » ; dans le legacy, « tout stocké ». La clôture n'entre rien en stock. La double alerte legacy (AF §7 risque 6) a disparu. Réouverture motivée au back-office (`ReopenReception`). | Aucune | jt: `depot/__tests__/receptions.test.ts`, `offline/__tests__/closingBatch.test.ts` ; pt: `Feature/Receptions/CloseReceptionTest.php`, `Feature/Mobile/Receptions/CloseAndPhotoOperationTest.php` |
| H3 | Clôture forcée « Forcer clôture » d'une réception incomplète, avec **signature** sur pavé (`Signature_basc`, `_InDoor_ForcerClotureReception` avec image Base64 et auteur) (AF §4 ; AP Partie G « Signature_basc ») | Clôture **partielle** explicite (`partial=true`, bouton rouge). Statut `partial`. Audit avec le nombre de colis non constatés. | `scr/CloseReceptionSheet.tsx`, `CloseReception.php`, `H/CloseReceptionHandler.php` | Partiel | Aucune justification demandée. Même permission que la clôture normale (`receptions.close`). Pas de signature. Les colis non constatés restent « attendus », sans anomalie. | Écart 1 | pt: `Feature/Mobile/Receptions/CloseAndPhotoOperationTest.php` (« clôture partiellement sur demande explicite, jamais par défaut »), `Feature/Receptions/CloseReceptionTest.php` |

### I. Préparation des tournées et commandes de sortie

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| I1 | `Plans` : liste des tournées d'une date (calendrier), recherche par n° de plan, n° de package ou chauffeur (AP Partie E) | Liste des tournées du dépôt, de la veille au surlendemain (chauffeur, véhicule, progression, anomalies). Le scanner global trouve la tournée d'un colis. | `scr/TourListScreen.tsx`, `dep/tours/repository.ts`, `rt/tours/index.tsx`, `M/Mobile/Sync/DepotTours.php` | Partiel | Fenêtre fixe, pas de choix de date, pas de recherche par chauffeur ou par n° | Champ de recherche (n°, chauffeur, véhicule) sur la liste (écart 12) | jt: `screens/depot/__tests__/TourScreens.test.tsx` ; pt: `Feature/Mobile/Depot/DepotToursFeedTest.php` |
| I2 | `DetailPlan` : préparer un plan par scan de packages en ligne ou hors ligne (`_NewInDoor_Plans_scan_package`), compteur « préparés x/y » (AP Partie F) | Préparation par scan : un colis « à préparer » passe « prêt » d'un geste. Fiche d'état (manquant ou endommagé avec commentaire, photo). Opération `tour.package.prepare`, chaîne de garde jusqu'au chargement. | `scr/TourPrepareScreen.tsx`, `scr/useTourScan.ts`, `scr/PrepareLineSheet.tsx`, `dep/tours/commands.ts`, `dep/tours/prepareRules.ts`, `H/PrepareHandler.php`, `M/Tours/Actions/PrepareServicePackage.php` | Implémenté | Granularité : services actifs de la tournée. États tirés du référentiel. Un colis chargé ne se re-prépare pas. Un colis manquant à la réception est refusé à « prêt ». | Aucune | jt: `depot/__tests__/tours.test.ts`, `screens/depot/__tests__/PrepareRules.test.tsx`, `screens/depot/__tests__/StoreAndTourFlows.test.tsx` ; pt: `Feature/Mobile/Depot/PrepareOperationTest.php`, `Feature/Mobile/Depot/PrepareMissingPackageTest.php` |
| I3 | Modes Colis (`Colis.Prepare_Scan_Colis`) et Dossier dans `DetailPlan` (AP Partie F) | Colis seulement | — | Absent | Mode Dossier inutilisable dans le legacy (n° écrit en dur, AP §0.6). Pas d'items en V2. | Aucune (faible valeur) | aucun |
| I4 | Scan de zone ou d'emplacement dans le plan (`scanneNumber` = zone quand le plan n'en a pas) (AP Partie F) | Scanner un emplacement filtre les lignes rangées à cet emplacement | `scr/useTourScan.ts`, `scr/TourPrepareScreen.tsx` | Implémenté | Filtre de cueillette, pas d'affectation de zone au plan | Aucune | jt: `screens/depot/__tests__/TourScreens.test.tsx` |
| I5 | « Fin de préparation » puis choix du quai (`Planquais`, `_InDoor_Gestion_quais`) ; quitter l'écran clôture le plan (AP Partie E ; AP Partie F) | Aucun geste de fin de préparation, pas de quai. La tournée passe au chauffeur (chargement `tour.package.load`). | — | Absent | Pas de modèle de quai. Pas d'état « préparation terminée » sur la tournée. | Écart 9 (décision) | aucun |
| I6 | Commandes de sortie : `CommandeExit` (à confirmer / en attente, conversion d'un ordre de transport) et `PreparerCommandeExit` (scan de l'UR source, des UV, du package destination) (AP Partie E) | Aucun geste mobile. Côté back-office : `OrderStockPlanner`, `ConsumeOrderStock`, réservations. | `M/Stock/Services/OrderStockPlanner.php`, `M/Stock/Actions/ConsumeOrderStock.php` | Absent | La sortie de stock se fait à la confirmation de commande, sans prélèvement physique scanné | Écart 17 (décision) | aucun |

### J. Inventaire, expédition, récupération client

| # | Fonction legacy (référence) | Équivalent V2 | Fichiers V2 | Statut | Différences fonctionnelles | Corrections nécessaires | Tests existants |
|---|---|---|---|---|---|---|---|
| J1 | `Inventaire` et `_ReceptionInventaire` : liste des inventaires, scan emplacement puis packages, codes -5 à 4, « Inclure/Exclure », photo, clôture (`_InDoor_inventory_details`) (AP Partie D) | Aucun module d'inventaire. Les anomalies « introuvable » et « retrouvé » couvrent un colis à la fois. | `M/PackageAnomalies/*` (voisin) | Absent | Pas de campagne d'inventaire ni de comparaison théorique/physique | Écart 15 (décision) | aucun |
| J2 | `Expedition` et `ReceptionExpedition` : expéditions inter-agences par date et agence de destination, scan qui passe le package en statut 29 « expédié » (`_InDoor_expedition_Package`) (AP Partie D) | Aucun | — | Absent | Pas de transfert inter-dépôts de colis en V2 | Écart 18 (décision) | aucun |
| J3 | `DossierPuP` et `Recuperation_client` : dossiers en attente de retrait, scan de chaque package remis, poids et volume restants (`_AppInDoor_DossierPickUp_ScanPackage_Agence`) (AP Partie G) | Aucun | — | Absent | Un colis remis au client au comptoir ne sort d'aucun flux | Écart 14 (décision) | aucun |

### K. Fonctions V2 sans équivalent AppIndoor (pour information, non comptées)

| Fonction V2 | Fichiers | Remarque |
|---|---|---|
| Constat « manquant » et état « intact/endommagé » séparé de la présence | `CheckReceptionPackage.php` | Le legacy ne connaissait que « scanné » |
| Conflits de version tranchés à l'écran (garder la valeur serveur ou reconstater) | `dep/receptions/commands.ts`, `dep/stock/commands.ts`, `dep/tours/commands.ts` | Remplace les « Confirmer / Forcer » |
| Réouverture motivée et auditée d'une réception (back-office) | `M/Receptions/Actions/ReopenReception.php` | Permission `receptions.close` |
| Retours de tournée au dépôt : confirmer chaque colis (avec emplacement), clôturer avec motif si des colis manquent | `scr/ReturnListScreen.tsx`, `scr/ReturnDetailScreen.tsx`, `scr/ConfirmReturnSheet.tsx`, `scr/CloseReturnSheet.tsx`, `H/ConfirmReturnHandler.php`, `H/CloseReturnHandler.php` | ACR décrit la prise en charge 29/31 côté chauffeur RN, pas dans AppIndoor |
| Anomalies de colis (introuvable, endommagé, réapparu), retenue de stock opérationnel | `M/PackageAnomalies/*`, `M/Mobile/Sync/DepotStock.php` | Ouvertes au retour ou à la main (back-office) |
| États d'anomalie de préparation, avec photo | `scr/PrepareLineSheet.tsx`, `H/PreparePhotoHandler.php` | — |

## 5. Écarts à combler

Les écarts sont classés par impact métier, du plus fort au plus faible. Aucun ne revient sur les règles de §2. **[DÉCISION]** signale un point qui demande un arbitrage métier avant le code : une table nouvelle liée à des tables existantes, un `ALTER` sur une table existante, ou un choix de matériel. L'effort se lit ainsi : **S** ≤ 2 j, **M** 3 à 7 j, **L** > 7 j (backend, mobile et tests).

### Écart 1. Clôture exceptionnelle justifiée, autorisée et signée (H3), effort M

- **Backend** :
  - `CloseReception::execute()` reçoit un `?CloseJustification` (motif, `signatureDocumentId`).
  - Pour `partial=true`, le motif (3 caractères au moins) devient obligatoire, ainsi qu'une permission distincte `receptions.close_partial`, ajoutée au `PermissionSeeder` (insertion de ligne, pas d'`ALTER`).
  - L'audit `reception.closed` porte `reason`, `pending` et la liste des liens non constatés.
  - `H/CloseReceptionHandler.php` valide `reason` et `signatureSha256`. La signature, envoyée par `sync/media`, est rattachée à la réception par `M/Mobile/Actions/LinkMobileMedia.php` (`Document` existant).
  - Le même champ s'ajoute à `POST receptions/{id}/close` (back-office).
- **Option** : à la clôture partielle, ouvrir une anomalie « introuvable » pour chaque colis non constaté (`OpenPackageAnomaly`, source `reception`), à arbitrer avec l'écart 3.
- **Mobile** :
  - `scr/CloseReceptionSheet.tsx` : champ motif obligatoire et pavé de signature (nouveau composant `SignaturePad`, réutilisable depuis la preuve de livraison chauffeur s'il en existe un).
  - `dep/receptions/commands.ts::close` met le média en file avant l'opération.
  - `dep/access.ts` ajoute `closePartial`.
- **Dépendances** : aucune.
- **[DÉCISION]** :
  - signature obligatoire, ou seulement le motif ;
  - qui signe (agent ou chauffeur livreur) ;
  - garder le motif dans l'audit seulement (sans `ALTER`), ou dans une colonne `receptions.close_reason` (`ALTER` d'une table existante, à confirmer).

### Écart 2. Exception « colis inconnu » enregistrée et traitée (C6), effort M [DÉCISION]

- **Backend** :
  - **Table nouvelle** `reception_exceptions` : organisation, réception, code lu, commentaire, photo (`Document`), signalé par et le, statut `open/resolved/rejected`, résolution, résolu par et le. Elle référence `receptions` sans la modifier.
  - Action `ReportReceptionException`, opération mobile `reception.exception.report` (permission `receptions.check`, idempotente par réception et code ouvert).
  - Action `ResolveReceptionException` au back-office (permission nouvelle `receptions.resolve_exceptions`). Issues possibles :
    - « colis d'une autre réception » ;
    - « rejeté, renvoyé au fournisseur » ;
    - « création exceptionnelle », qui renvoie à l'écart 4.
  - Audit à chaque étape.
- **Mobile** : sur un refus « colis inconnu » (`scr/useReceptionScan.ts`), un bouton « Signaler » ouvre une fiche (commentaire, photo) et met l'opération en file. La liste des exceptions ouvertes apparaît dans le détail de la réception, et un compteur au tableau de bord (A1).
- **Dépendances** : aucune. L'écart 4 s'y branche.
- **Décision** : créer la table et choisir les issues de résolution.

### Écart 3. Suite donnée à un dommage ou à un manque constaté : anomalie et réclamation depuis le dépôt (D3), effort M [DÉCISION]

- **Backend** :
  - Dans `CheckReceptionPackage`, un constat `damaged` ouvre une anomalie « endommagé », et un constat `missing` une anomalie « introuvable », par `OpenPackageAnomaly` (source `reception`, idempotent par colis et par type).
  - Option : une opération `depot.claim.create` qui réutilise `CreateClaimAction` (le client est obligatoire, la tournée facultative), avec un type de réclamation configuré.
- **Mobile** : dans `scr/CheckPackageSheet.tsx`, une case « ouvrir une réclamation » et un choix de cause ; un lien vers l'anomalie depuis `scr/PackageRow.tsx`.
- **Dépendances** : écart 8 (causes), si l'on veut des causes codées.
- **[DÉCISION]** :
  - anomalie automatique ou à la demande ;
  - la valeur `reception` de la colonne `package_anomalies.source` est-elle admise sans migration ? À vérifier.
  - un colis « introuvable » à la réception doit-il sortir du stock opérationnel (`holds_stock_types`) ?

### Écart 4. Créations exceptionnelles : réception, colis, association à une commande (C3, C4, C8, C10), effort L [DÉCISION]

- **Backend** : trois actions distinctes du constat, au back-office d'abord, chacune avec sa permission (`receptions.create_exceptional`, `packages.create_exceptional`, `packages.link_order_exceptional`), un motif obligatoire et un audit dédié (`reception.created_exceptionally`, etc.).
  - La réception exceptionnelle reprend les champs de transport entrant (C4).
  - Le colis exceptionnel naît rattaché à une commande existante, ou à une commande « à identifier » du client.
  - L'association exceptionnelle crée le lien `reception_packages` ou `package_order_lines` sous contrôle.
- **Mobile, plus tard** : seulement la résolution d'une exception de l'écart 2, jamais dans l'écran de constat.
- **Dépendances** : écart 2.
- **[DÉCISION]** :
  - marquer l'origine exceptionnelle demande un `ALTER` de `receptions` (origine, transport entrant) et peut-être de `packages`. On peut aussi l'éviter avec une table de traçabilité nouvelle.
  - commande « à identifier » ou non ;
  - ces gestes vont-ils au terminal ?

### Écart 5. Vue par commande dans la réception (B3, B11, E6), effort S

- **Backend** : `M/Mobile/Sync/ReceptionRows.php` sert `order: { id, number }` sur chaque colis de réception. C'est une lecture seule, sans migration.
- **Mobile** :
  - `dep/receptions/types.ts`, `selectors.ts` : regroupement et filtre par commande, progression par commande, comme le « P: x/y » du dossier legacy ;
  - `scr/ReceptionDetailScreen.tsx` : scanner un n° de commande filtre la liste ;
  - `scr/PackageDetailScreen.tsx` : lien « colis de cette commande ».
- **Dépendances** : aucune.

### Écart 6. Photos multiples et consultation (D1, D2), effort S

- **Backend** :
  - `H/ReceptionPhotoHandler.php` accepte déjà une opération par photo : vérifier qu'il n'y a pas de doublon par constat.
  - Lecture `GET /api/v1/mobile/packages/{id}/photos` (liste de documents du colis, URL signées), permission `receptions.view`.
- **Mobile** : `scr/CheckPackageSheet.tsx` et `scr/PrepareLineSheet.tsx` gardent une liste de `Photo` (jusqu'à 5, comme la preuve chauffeur). Galerie en ligne dans `scr/PackageDetailScreen.tsx`.
- **Dépendances** : aucune.

### Écart 7. Bilan de clôture « rangés / à ranger » (H1), effort S

- **Mobile** : `dep/receptions/selectors.ts` croise les colis reçus et l'emplacement du cache stock (`dep/stock/repository.ts`). `scr/CloseReceptionSheet.tsx` affiche « n reçus non rangés ». C'est informatif : la clôture n'impose pas le rangement, contrairement au legacy.
- **Dépendances** : aucune.

### Écart 8. Causes codées de dommage ou de refus (B8), effort S à M [DÉCISION]

- **Backend** :
  - Référentiel de causes : lignes semées dans `types` ou `statuses`, sans table nouvelle.
  - Champ `causeCode` dans `CheckReceptionPackageData` et dans l'opération.
  - Stockage : audit seulement, ou colonne `reception_packages.cause_code` (`ALTER`).
- **Mobile** : sélection de la cause dans `scr/CheckPackageSheet.tsx`.
- **[DÉCISION]** :
  - faut-il un état « refusé » (colis présent mais non accepté) distinct de « endommagé » ? Cela ajoute une valeur à `ReceptionCondition` ou à `ReceptionPresence` ;
  - colonne ou audit.

### Écart 9. Fin de préparation et quai (I5), effort M [DÉCISION]

- **Backend** : une action `FinishTourPreparation` pose un statut de tournée du référentiel `tour` (par exemple `prepared`), si la transition existe, et l'audite. Le quai suppose un référentiel de quais par dépôt (table nouvelle).
- **Mobile** : bouton « Préparation terminée » dans `scr/TourPrepareScreen.tsx`, avec le reste à préparer et, plus tard, le choix du quai.
- **[DÉCISION]** : statut de tournée, modèle de quai.

### Écart 10. Impression directe et imprimante mémorisée (G4), effort M [DÉCISION]

- **Mobile** : `mobile/src/runtime/labels.ts` envoie le ZPL déjà servi (`format=zpl`) à une imprimante Bluetooth ou réseau. Imprimante choisie et mémorisée sur l'appareil.
- **Décision** : modèle d'imprimante, Bluetooth ou réseau (le README le laisse ouvert).

### Écart 11. Mode de saisie tracé (A5), effort S

- `entryMode` dans les charges utiles de `reception.package.check`, `package.store` et `tour.package.prepare`, validé par les gestionnaires et écrit dans l'audit (sans `ALTER`).
- Le mobile le renseigne depuis `scr/ScanField.tsx` (champ tapé ou douchette).

### Écart 12. Recherche dans la liste des tournées (I1), effort S

- Champ de recherche (n°, chauffeur, véhicule) sur `scr/TourListScreen.tsx`, filtré dans `dep/tours/repository.ts`.
- Choix de date seulement si la fenêtre servie s'élargit, ce qui pèse sur le coût de `changes`.

### Écart 13. Emplacement temporaire (B15), effort S [DÉCISION]

- Statut d'emplacement « temporaire » au référentiel, ajouté à `mobile.depot.storable_location_statuses`.
- Bouton « Ranger » dans la fiche de constat.
- **Décision** : le métier veut-il des emplacements temporaires `#…` ?

### Écart 14. Récupération client au dépôt (J3), effort M à L [DÉCISION]

- **Backend** : modéliser le retrait comme un service de commande « retrait dépôt ». Liste servie au dépôt ; opération `depot.pickup.handover` par colis, avec preuve (nom, signature, réutiliser `ProofHandler` et `Document`) et statut de ligne `delivered`. Permission `orders.pickup_handover`.
- **Mobile** : écrans liste, détail et scan, sur le modèle des retours.
- **[DÉCISION]** : type de service, statuts, preuve exigée.

### Écart 15. Inventaire (J1), effort L [DÉCISION]

- **Backend** : tables nouvelles `inventory_campaigns`, `inventory_counts` (emplacement, colis, constat). Actions ouvrir, compter, inclure ou exclure, clôturer. Les écarts ouvrent des anomalies (`OpenPackageAnomaly`).
- **Mobile** : écran de campagne (emplacement puis colis).
- **Dépendances** : écart 3.
- **[DÉCISION]** : tables nouvelles, inventaire par colis seulement ou aussi par article (écart 16).

### Écart 16. Réception marchandise et unités UV/UC/UR, palettes (F1 à F5, E2, E4, G2, B9), effort L [DÉCISION]

- **Backend** :
  - **Tables nouvelles** :
    - unités du catalogue (UV, UC, UR, facteurs) liées à `customer_catalog_items` ;
    - unités logistiques UR (palette, n° généré, emplacement) liées au stock ;
    - lignes attendues par article d'une réception.
  - Actions : confirmer une quantité par unité, avec acceptation motivée d'un écart ; créer, supprimer et placer une palette ; mouvement d'entrée de stock (`CreateStockMovementAction`).
  - Étiquettes UR et UV.
- **Mobile** : écrans réception article, palette et placement.
- **[DÉCISION]** :
  - modèle complet, en contact avec `stock_items`, `stock_balances` et le catalogue ;
  - la réception marchandise est-elle encore pratiquée ?

### Écart 17. Commandes de sortie préparées au scan (I6), effort L [DÉCISION]

- Dépend de l'écart 16 (prélèvement par UR/UV).
- **Décision** : la sortie physique doit-elle être scannée, ou la consommation à la confirmation suffit-elle ?

### Écart 18. Expédition inter-agences (J2), effort L [DÉCISION]

- Transfert de colis entre dépôts : expédition, réception au dépôt d'arrivée, statuts, audit. Recoupe les réceptions : une réception de transfert serait-elle créée par l'expédition, et non par un import ?
- **Décision** : modèle de transfert.

### Écart 19. Regroupement, composition, shipment, reconditionnement (B13, B14, E5), effort L [DÉCISION]

- Actions de regroupement (`parent_package_id` existe) et de retrait d'article d'un colis, auditées, avec étiquette du colis porteur.
- Déjà listé BLOCKED_DESIGN_DECISION dans `docs/mobile/README.md`.

## 6. Limites

- Les sources C# n'ont pas été ouvertes. La comparaison s'appuie sur AF et AP, qui citent le code. Les comportements « (déduit) » des procédures SQL n'ont pas été vérifiés.
- ACR décrit l'application chauffeur React Native. Il a servi seulement à situer le chargement et la prise en charge des retours, qui relèvent en V2 de l'espace Chauffeur et des retours au dépôt (§4 K).
- Les parcours Maestro du dépôt (`mobile/e2e/depot-*.yaml`) existent mais n'ont jamais été exécutés par Maestro (README, phase 10). Ils ne sont pas cités comme tests.

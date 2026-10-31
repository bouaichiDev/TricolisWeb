# Application mobile — Phase 3 : Dépôt, colis, étiquettes, emplacements

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** au dépôt, un agent retrouve un colis (scan ou recherche) et voit son contenu, sa commande, sa réception et
son emplacement ; il range des colis (scan de l'emplacement, puis des colis) hors ligne compris ; il réimprime une
étiquette.

**Architecture:** le flux du dépôt s'enrichit des colis présents et des emplacements du dépôt. Le rangement est une
opération (`package.store`) appliquée par une Action dédiée qui revérifie que l'emplacement appartient au dépôt du
colis et qu'il est actif. Aucune colonne ajoutée : `packages` n'a pas de version, l'emplacement vu par l'agent
(`expectedLocationId`) sert d'arbitre — s'il a changé entre-temps, conflit. L'étiquette est produite par le serveur
(PDF, et ZPL pour une imprimante thermique) ; l'application imprime le PDF par le service d'impression du système.

**Hors périmètre :** regroupement, reconditionnement, création de colis — aucune Action existante →
`BLOCKED_DESIGN_DECISION` ; impression ZPL directe en Bluetooth (modèle d'imprimante à confirmer) → décision ouverte.

---

### Task 1: Colis et emplacements du dépôt dans le flux

**Files:** `app/Modules/Mobile/Sync/{DepotStock.php, PackageRows.php}`, `DepotFeed.php` (clés `packages`,
`stockLocations`), `ScopeResolver` inchangé ; tests `tests/Feature/Mobile/Depot/DepotStockFeedTest.php`.

**Produces:** un colis est « au dépôt » s'il a été reçu dans une réception de ce dépôt ou s'il est rangé à un
emplacement de ce dépôt ; ligne colis = code, référence, description, quantité, poids, commande (numéro, client),
réception (numéro), emplacement (code), contenu (lignes de commande allouées) ; emplacements actifs du dépôt (code,
code-barres, zone). Changements par `updated_at` du colis et de l'emplacement (après validation, comme les réceptions).

- [ ] Tests : seuls les colis du dépôt (un colis d'un autre dépôt n'apparaît jamais) ; emplacement inactif absent ;
  contenu présent ; changement d'emplacement visible dans `changes` → FAIL → PASS.

### Task 2: Ranger un colis

**Files:** `app/Modules/Packages/Actions/StorePackageAtLocation.php` (audit `package.stored` sur le colis — chaîne de
garde), `app/Modules/Mobile/Sync/Handlers/StorePackageHandler.php` (`package.store`,
`{packageId|packageBarcode, locationId|locationBarcode, expectedLocationId}`), permission `packages.store`
(PermissionSeeder, DEPOT_AGENT) ; tests `tests/Feature/Mobile/Depot/StoreOperationTest.php`.

- [ ] Tests : rangement accepté puis rejoué sans double audit ; emplacement d'un autre dépôt ou inactif → `invalid` ;
  colis hors dépôt servi → `not_found` ; emplacement vu périmé → `conflict` avec l'emplacement actuel ; sans
  `packages.store` → `forbidden` → FAIL → PASS.

### Task 3: Étiquette

**Files:** `app/Modules/Packages/Labels/{Code128.php, PackageLabel.php, ZplLabel.php}`, vue
`resources/views/labels/package.blade.php` (PDF dompdf, code-barres Code 128 dessiné en barres HTML),
`GET /api/v1/mobile/packages/{id}/label?format=pdf|zpl` (périmètre dépôt, `packages.store`), audit
`package.label_printed` ; app : `expo-print` (impression du PDF par le système) ; tests
`tests/Feature/Mobile/Depot/LabelTest.php`, `tests/Unit/Packages/Code128Test.php`.

- [ ] Tests : Code 128 (jeu B, somme de contrôle) ; ZPL contient le code et `^BC` ; PDF servi en `application/pdf` ;
  colis hors périmètre → 404 ; chaque impression auditée → FAIL → PASS.

### Task 4: Écrans

**Files:** `mobile/src/depot/stock/{repository.ts, commands.ts, types.ts}`, `mobile/src/screens/depot/{PackageSearchScreen,
PackageDetailScreen, StoreScreen}.tsx`, routes `mobile/src/app/depot/{packages/index.tsx, packages/[id].tsx, store.tsx}`,
`src/i18n/fr.ts` ; tests logique et RNTL.

- [ ] Tests : recherche par code ou référence ; fiche colis (contenu, emplacement, « rangement en attente ») ;
  rangement : scan emplacement puis colis enchaînés, emplacement inconnu refusé, colis hors dépôt signalé ; conflit
  d'emplacement affiché ; réimpression → FAIL → PASS.

### Task 5: Vérification et commit

- [ ] Correctifs de la relecture de la phase 2 ; Maestro `mobile/e2e/depot-store.yaml` (exécution en phase 10).
- [ ] Pint, Pest complet détaché, Vitest, `mobile` lint/typecheck/test, Playwright portails après re-semis, registre,
  commit `feat(mobile): phase 3 — colis, emplacements et étiquettes au dépôt`.

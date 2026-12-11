# Application mobile — Phase 5 : Chargement du camion (chauffeur)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** le chauffeur télécharge ses tournées (celles dont il est le chauffeur affecté) et les colis préparés ; il
charge en scannant, voit le manifeste chargé / attendu / manquant / signalé, valide le chargement et part — hors ligne
compris, sans qu'un chargement soit réputé confirmé avant l'accusé du serveur.

**Architecture:** la chaîne de possession se lit sur la même ligne que la préparation
(`order_service_packages.status`) : à préparer → prêt (dépôt) → **chargé** (chauffeur) ; le code `loaded` (Chargé)
rejoint le référentiel `order_service_package` (`PreparationStatusSeeder`), et l'audit trace chaque transfert (qui,
quand, véhicule, de → vers). Charger un colis non prêt n'écrase rien : **conflit** avec l'état actuel — la préparation
du dépôt, faite hors ligne elle aussi, peut arriver après ; le chauffeur rescanne une fois qu'elle est passée. Le
départ réutilise `UpdateTourAction` (statut `in_progress`, `actual_start_at` = heure de l'appareil, audit
`tour.status_changed`) et exige le manifeste complet ou un départ partiel explicite avec motif.

**Hors périmètre :** capacité du véhicule (aucune donnée de capacité fiable sur les véhicules → décision ouverte) ;
livraison et retours (phases 6 à 8).

---

### Task 1: Tournées du chauffeur dans le flux

**Files:** `app/Modules/Mobile/Sync/{DriverTours.php, DriverFeed.php}`, `SyncController` (périmètre `driver`),
`PreparationStatusSeeder` (`loaded`), `config/mobile.php` (`driver.preparation.loaded`), `Referentials`
(`settings.loading`) ; tests `tests/Feature/Mobile/Driver/DriverToursFeedTest.php`.

**Produces:** tournées dont `driver_id` est le chauffeur du compte (relu à chaque requête), du jour et du lendemain,
planifiées/confirmées/en cours ; lignes comme au dépôt (services actifs seulement) avec l'état de préparation ; servies
entières à chaque fois. Une tournée réaffectée à un autre chauffeur disparaît de l'appareil.

- [ ] Tests : seules les tournées du chauffeur ; tournée d'un autre chauffeur absente ; réaffectée → absente au
  changement suivant ; compte sans chauffeur → périmètre refusé → FAIL → PASS.

### Task 2: Charger et partir

**Files:** `app/Modules/Tours/Actions/{LoadServicePackage.php, DepartTour.php}`,
`app/Modules/Mobile/Sync/Handlers/{LoadHandler.php, DepartHandler.php}` (`tour.package.load`, `tour.depart`), permission
`tours.load` (rôle chauffeur) ; tests `tests/Feature/Mobile/Driver/{LoadOperationTest, DepartOperationTest}.php`.

- [ ] Tests : chargement d'un colis prêt accepté puis rejoué sans double audit ; colis non prêt → `conflict` avec l'état
  actuel ; colis étranger (autre tournée) → `not_found` ; double scan → aucune écriture ; chauffeur non affecté →
  `not_found` ; départ complet accepté, départ incomplet sans motif → `invalid`, avec motif → accepté et audité ;
  départ rejoué → aucune écriture → FAIL → PASS.

### Task 3: Écrans du chauffeur

**Files:** `mobile/src/driver/tours/{types, repository, commands, overlay, useDriverTours}.ts`, écrans
`mobile/src/screens/driver/{DriverTourListScreen, LoadingScreen, DepartSheet}.tsx`, routes
`mobile/src/app/driver/tours/{index,[id]}.tsx`, `fr.ts` ; tests logique et RNTL.

- [ ] Tests : manifeste chargé / attendu / signalé ; scan → chargé en attente ; colis d'une autre tournée signalé ;
  double scan sans nouvelle opération ; conflit « non préparé » montré ; départ partiel avec motif → FAIL → PASS.

### Task 4: Vérification et commit

- [ ] Correctifs de la relecture de la phase 4 ; Maestro `mobile/e2e/driver-loading.yaml` (exécution en phase 10).
- [ ] Pint, Pest complet détaché, Vitest, `mobile` lint/typecheck/test, Playwright portails après re-semis, registre,
  commit `feat(mobile): phase 5 — chargement du camion`.

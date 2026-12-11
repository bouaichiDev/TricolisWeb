# Application mobile — Phase 4 : Préparation des tournées au dépôt

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** au dépôt, un agent voit les tournées de son dépôt (date, heure, chauffeur, véhicule), la liste des colis à
préparer par arrêt et par service planifié, et prépare : scan de l'emplacement, scan du colis, « prêt », « manquant »
ou « endommagé » (commentaire, photo), hors ligne compris, à plusieurs agents sans double préparation.

**Architecture:** la granularité réelle de planification est le service (`TourStopService` actif → `OrderService` →
`OrderServicePackage` → `Package`) : on ne prépare que les colis des services affectés à la tournée, jamais toute la
commande. L'état de préparation est porté par la colonne existante `order_service_packages.status` (défaut `pending`,
jamais écrite jusqu'ici) ; ses codes sont déclarés au référentiel des statuts (source `order_service_package` :
`pending` À préparer, `prepared` Prêt, `missing` Manquant, `damaged` Endommagé) et servis à l'application — aucune
table ni colonne nouvelle. Une Action `PrepareServicePackage` verrouille la ligne ; l'état vu par l'agent
(`expectedStatus`) arbitre : changé entre-temps, conflit. Audit `order_service_package.prepared` (qui, quand, de → vers,
commentaire). Les photos réutilisent `sync/media`, rattachées à la ligne `order_service_package`.

**Hors périmètre :** replanification (interdite par la spécification) ; manifeste de chargement — aucun module existant
→ décision ouverte ; chargement camion (phase 5).

---

### Task 1: Tournées du dépôt dans le flux

**Files:** `app/Modules/Mobile/Sync/{DepotTours.php, TourRows.php}`, `DepotFeed.php` (clés `tours`, `tourPackages`),
`StatusSeeder` (source `order_service_package`), `Referentials` (statuts servis) ; tests
`tests/Feature/Mobile/Depot/DepotToursFeedTest.php`.

**Produces:** tournées du dépôt servi, de la veille au surlendemain, statuts planifiés/confirmés/en cours (constantes de
`TourStatus`, pas de littéraux) ; chaque tournée porte la liste complète de ses lignes à préparer (une par
`OrderServicePackage` d'un service actif de la tournée) : arrêt (séquence, ville), service (type), commande, client,
colis (code, référence, poids, dimensions), emplacement (code), statut de préparation, `alsoOn` (autres tournées actives
du même colis). Une tournée modifiée (arrêt retiré, service réaffecté) renvoie sa liste complète : l'appareil retire ce
qui n'y est plus.

- [ ] Tests : tournée d'un autre dépôt absente ; service inactif (réaffecté) absent ; colis d'une commande dont un seul
  service est planifié : seuls ses colis ; colis sur deux tournées → `alsoOn` ; changement visible dans `changes` → FAIL → PASS.

### Task 2: Préparer un colis

**Files:** `app/Modules/Planning/Actions/PrepareServicePackage.php`, `app/Modules/Mobile/Sync/Handlers/PrepareHandler.php`
(`tour.package.prepare`, `{tourId, servicePackageId|packageBarcode, status, comment?, expectedStatus}`),
`PreparePhotoHandler` (`tour.package.photo`), permission `tours.prepare` (PermissionSeeder, DEPOT_AGENT) ; tests
`tests/Feature/Mobile/Depot/PrepareOperationTest.php`.

- [ ] Tests : préparé puis rejoué sans double audit ; même état → aucune écriture ; manquant/endommagé sans commentaire
  → `invalid` ; état vu périmé (autre agent) → `conflict` avec l'état actuel ; ligne retirée de la tournée → `not_found` ;
  tournée d'un dépôt non servi → `not_found` ; tournée terminée/annulée → `invalid` ; sans droit → `forbidden` ;
  code-barres ambigu dans la tournée → `invalid` → FAIL → PASS.

### Task 3: Écrans

**Files:** `mobile/src/depot/tours/{types, repository, commands, useTours}.ts`, écrans
`mobile/src/screens/depot/{TourListScreen, TourPrepareScreen, PrepareLineSheet}.tsx`, routes
`mobile/src/app/depot/tours/{index,[id]}.tsx`, `fr.ts` ; tests logique et RNTL.

- [ ] Tests : liste des tournées (progression préparés / total, anomalies) ; préparation : scan emplacement (filtre),
  scan colis → prêt en un geste, colis d'une autre tournée signalé, colis inconnu signalé ; manquant/endommagé avec
  commentaire et photo ; conflit avec les deux états, garder la valeur du serveur ; ligne retirée hors ligne → opération
  rejetée visible ; préparation partielle → FAIL → PASS.

### Task 4: Vérification et commit

- [ ] Correctifs de la relecture de la phase 3 ; Maestro `mobile/e2e/depot-prepare.yaml` (exécution en phase 10).
- [ ] Pint, Pest complet détaché, Vitest, `mobile` lint/typecheck/test, Playwright portails après re-semis, registre,
  commit `feat(mobile): phase 4 — préparation des tournées au dépôt`.

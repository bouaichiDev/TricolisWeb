# R5 — Dépôt de rattachement et coûts des ressources

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chaque ressource a un dépôt de départ et de retour par défaut, et des coûts datés (jour, tournée, km, heure, arrêt) qui donnent le coût et la marge d'une tournée.

**Architecture:** colonnes `start_depot_id` / `end_depot_id` sur `drivers`, `vehicles`, `trailers` (ALTER A3). Le dépôt de départ propose le dépôt de la tournée,
le dépôt de retour devient le point d'arrivée du calcul TomTom. Les coûts sont une table morph datée du module `Resources` ; `TourCostEstimate` les applique à la tournée.

**Tech Stack / Spec / Global Constraints / Review Focus :** voir `2026-12-06-ressources-00-vue-ensemble.md`. Prérequis : R1 à R4.

---

### Task 1: Dépôts de rattachement (ALTER A3 — accord requis)

**Files:**
- Create: `database/migrations/2026_12_11_100000_add_home_depots_to_resources.php`
- Modify: modèles, DTOs, requêtes et ressources API de `Driver`, `Vehicle`, `Trailer` ; `ProviderScopeGuard` (ajout `depot(string $depotId, string $organizationId): Depot`)
- Test: `tests/Feature/Api/V1/Resources/HomeDepotTest.php`

**Interfaces:**
- Produces: sur `drivers`, `vehicles`, `trailers` : `start_depot_id` char(26) null, `end_depot_id` char(26) null, FK `depots` `restrictOnDelete`, index.
- API : `startDepotId`, `endDepotId` (`endDepotId` null = retour au dépôt de départ) ; ressource rend aussi `startDepot {id, code, name}`.

Règles (422) : dépôt d'une agence de l'organisation active (« Ce dépôt n'appartient pas à l'organisation active. ») ;
supprimer un dépôt encore dépôt de rattachement → refus existant du FK traduit en 409 « Ce dépôt est le dépôt de rattachement de {n} ressource(s). ».

- [ ] **Step 0: Obtenir l'accord explicite de l'utilisateur sur A3.** Sans accord : s'arrêter ici.
- [ ] **Step 1: Write the failing tests** : véhicule avec dépôt de départ et de retour différents ; dépôt d'une autre organisation → 422 ; suppression du dépôt → 409.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/HomeDepotTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** + `vendor\bin\pest tests/Feature/Api/V1/Fleet tests/Feature/Api/V1/Drivers tests/Feature/Depots` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): dépôts de rattachement`

### Task 2: Dépôts utilisés par la tournée et le calcul d'itinéraire

**Files:**
- Modify: `app/Modules/Tours/Actions/CreateTourAction.php`, `app/Modules/Planning/Schedule/TourScheduleInputs.php:47-57` (`depotPoint`), `RouteEstimateInvalidator` (changement de dépôt de retour du véhicule)
- Test: `tests/Feature/Api/V1/Tours/TourHomeDepotTest.php`, `tests/Feature/Planning/TourScheduleEndDepotTest.php`

**Interfaces:**
- Création de tournée sans `depotId` mais avec `vehicleId` : `depot_id` = `vehicle.start_depot_id`, à défaut `driver.start_depot_id`, à défaut null (comportement actuel).
  Le dépôt doit appartenir à l'agence de la tournée, sinon il n'est **pas** repris (pas d'erreur).
- `TourScheduleInputs` : `start` = dépôt de la tournée (inchangé) ; `end` = `vehicle.end_depot_id` s'il est renseigné et différent, sinon le dépôt de la tournée (inchangé).

- [ ] **Step 1: Write the failing tests** : tournée créée sans dépôt reprend celui du véhicule ; dépôt du véhicule d'une autre agence non repris ;
  `ScheduleInput->end` = coordonnées du dépôt de retour du véhicule ; sans dépôt de retour, `end == start` (non-régression).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours/TourHomeDepotTest.php tests/Feature/Planning/TourScheduleEndDepotTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.** Le changement d'arrivée modifie l'empreinte de l'estimation : vérifier que `RouteEstimates` la recalcule (test dédié).
- [ ] **Step 4: Run** + `vendor\bin\pest tests/Feature/Planning` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(planning): départ et retour aux dépôts de rattachement`

### Task 3: Coûts des ressources

**Files:**
- Create: `database/migrations/2026_12_11_100100_create_resource_costs_table.php`, `app/Modules/Resources/Models/ResourceCost.php`, `Enums/CostType.php`,
  Actions `{Set,Update,Remove}ResourceCost`, `app/Http/Controllers/Api/V1/Resources/ResourceCostController.php`, requêtes, ressource
- Modify: `routes/api.php`, `PermissionSeeder` (`resources.costs.view`, `resources.costs.manage` — non donnés aux rôles du portail fournisseur), `PermissionMenuMap`
- Test: `tests/Feature/Api/V1/Resources/ResourceCostTest.php`

**Interfaces:**
- Produces: `enum CostType: string { case PerDay = 'per_day'; case PerTour = 'per_tour'; case PerKm = 'per_km'; case PerHour = 'per_hour'; case PerStop = 'per_stop'; }`
- Produces: `resource_costs` (`id`, `organization_id`, `resource_type`, `resource_id`, `cost_type` string(16), `amount` decimal(12,4), `currency_code` char(3),
  `valid_from` date null, `valid_to` date null, `created_by`, `created_at`).
- Routes : `GET|POST resources/{resourceType}/{resourceId}/costs` ; `PATCH|DELETE resource-costs/{resourceCost}`.

Règles (422) : `amount >= 0` ; `currency_code` = `organizations.currency_code` (« Les coûts se saisissent en {devise}. ») ;
pas de chevauchement de validité pour la même ressource et le même `cost_type` (`DatedRows`). Audit `resource.cost_set|updated|removed`.

- [ ] **Step 1: Write the failing tests** : coût au km d'un véhicule ; deuxième coût au km qui chevauche → 422 ; autre devise → 422 ;
  utilisateur sans `resources.costs.view` → 403 sur la liste.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/ResourceCostTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): coûts datés des ressources`

### Task 4: Coût et marge d'une tournée

**Files:**
- Create: `app/Modules/Tours/Services/TourCostEstimate.php`, `app/Modules/Tours/DTOs/TourCost.php`, `app/Http/Controllers/Api/V1/Tours/TourCostController.php`,
  `app/Http/Resources/Api/V1/Tours/TourCostResource.php`
- Modify: `routes/api.php` (`GET tours/{tour}/cost-estimate`, permission `resources.costs.view`)
- Test: `tests/Feature/Api/V1/Tours/TourCostEstimateTest.php`

**Interfaces:**
- Produces: `TourCostEstimate::for(Tour $tour): TourCost`.
- Produces: `TourCost { string $total; string $currency; ?string $revenue; ?string $margin; list<array{resourceType: string, resourceId: string, costType: string,
  quantity: ?string, rate: string, amount: ?string}> $lines; list<string> $warnings }`.

Quantités par type de coût (taux valide à `tour_date`) :
- `per_day` = 1 ; `per_tour` = 1 ;
- `per_km` = `tours.distance_meters / 1000` ;
- `per_hour` = `tours.working_time_minutes / 60` ;
- `per_stop` = nombre de `tour_stops` hors statuts `cancelled` et `skipped`.

Ressources comptées : chauffeur, équipiers, véhicule, remorques, engins. Distance ou durée inconnue (null) : la ligne a `quantity` et `amount` null,
elle est exclue du total, et `warnings` contient « Distance inconnue : calculez l'itinéraire de la tournée. ».
`revenue` = somme des `order_services.customer_total_price` des prestations de la tournée (null si aucune) ; `margin = revenue - total`. Calculs `bcmath`, échelle 4, rendus à 2.

- [ ] **Step 1: Write the failing tests** : véhicule 0,85/km + 120/jour, chauffeur 25/h, tournée 142 km et 480 min →
  `total = '440.70'` (120 + 120,70 + 200) ; `revenue` et `margin` justes ; distance null → avertissement et ligne exclue ;
  taux qui change au 1er du mois appliqué selon `tour_date`.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours/TourCostEstimateTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tours): coût et marge estimés d'une tournée`

### Task 5: Écrans web

**Files:**
- Modify: formulaires chauffeur, véhicule, remorque (sélecteurs « Dépôt de départ », « Dépôt de retour »)
- Create: `frontend/src/modules/resources/components/ResourceCostsTab.tsx` (visible avec `resources.costs.view`), `frontend/src/modules/tours/components/TourCostCard.tsx`
- Modify: `TourDetailPage.tsx` (carte « Coût et marge » avec les avertissements)
- Test: `ResourceCostsTab.test.tsx` (onglet absent sans permission), `TourCostCard.test.tsx` (marge négative en rouge, avertissement de distance)

- [ ] **Step 1: Write the failing tests.** **Step 2: Run** `npx vitest run src/modules/resources src/modules/tours` — Expected: FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): dépôts de rattachement, coûts et marge`

## Hors périmètre R5
Le coût n'entre pas encore dans l'optimiseur (`app/Modules/Planning/Optimization/RouteCost.php`) : ce branchement sera une phase à part, une fois les coûts saisis et vérifiés sur des tournées réelles.

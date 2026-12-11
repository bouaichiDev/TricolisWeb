# R6 — Historique des caractéristiques des ressources

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** savoir quelle valeur s'appliquait à une date donnée pour chaque caractéristique d'une ressource, et figer celles d'une tournée au départ,
pour que l'historique des tournées passées reste juste.

**Architecture:** trois mécanismes complémentaires.
1. Les éléments **datés** de R3 à R5 (aptitudes, capacités, horaires, coûts) ont déjà `valid_from`/`valid_to` : rien à ajouter.
2. Les **colonnes fixes** (capacités et dimensions du véhicule et de la remorque, permis, attelage, type de personne, fournisseur, dépôts) sont versionnées dans
   `resource_characteristic_versions` à chaque création ou modification.
3. Au **départ** d'une tournée, un instantané complet de chaque ressource est écrit dans `tour_resource_snapshots` ; les écrans et calculs d'une tournée partie le lisent.

**Tech Stack / Spec / Global Constraints / Review Focus :** voir `2026-12-06-ressources-00-vue-ensemble.md`. Prérequis : R1 à R5.

---

### Task 1: Versions des caractéristiques fixes

**Files:**
- Create: `database/migrations/2026_12_12_100000_create_resource_characteristic_versions_table.php`, `app/Modules/Resources/Models/ResourceCharacteristicVersion.php`,
  `app/Modules/Resources/Services/CharacteristicVersions.php`, `app/Modules/Resources/Support/TrackedCharacteristics.php`
- Create: `database/migrations/2026_12_12_100100_backfill_resource_characteristic_versions.php`
- Modify: `{Create,Update}VehicleAction`, `{Create,Update}TrailerAction`, `{Create,Update}DriverAction`
- Test: `tests/Feature/Api/V1/Resources/CharacteristicVersionsTest.php`

**Interfaces:**
- Produces: `resource_characteristic_versions` (`id`, `organization_id`, `resource_type`, `resource_id`, `valid_from` datetime (UTC), `characteristics` json, `created_by` null, `created_at` ;
  index `(resource_type, resource_id, valid_from)`).
- Produces: `TrackedCharacteristics::for(ResourceType $type): list<string>` :
  - véhicule : `vehicle_type_id`, `provider_id`, `license_category`, `payload_capacity`, `volume_capacity`, `pallet_capacity`, `floor_length_m`, `gross_weight_kg`,
    `axle_weight_kg`, `length_m`, `width_m`, `height_m`, `coupling_type`, `start_depot_id`, `end_depot_id` ;
  - remorque : les mêmes, avec `trailer_type_id` au lieu de `vehicle_type_id` et sans `license_category` ;
  - personne : `kind`, `provider_id`, `start_depot_id`, `end_depot_id`.
- Produces: `CharacteristicVersions::record(Model $resource, ?User $user): ?ResourceCharacteristicVersion` — n'écrit **que si** une colonne suivie a changé depuis la dernière version.
- Produces: `CharacteristicVersions::at(ResourceType $type, string $resourceId, CarbonInterface $at): ?array` — dernière version avec `valid_from <= $at` ;
  avant la première version, rend la première (documenté : on ne connaît rien d'antérieur).

Rattrapage : une version par ressource existante, `valid_from` = instant de la migration, `created_by` null.

- [ ] **Step 1: Write the failing tests**
  - modifier la charge utile d'un véhicule crée une 2e version ; modifier seulement son `code` n'en crée pas ;
  - `at()` à une date entre les deux versions rend l'ancienne charge utile ;
  - `at()` avant la première version rend la première ;
  - le rattrapage crée exactement une version par véhicule, remorque et personne (test de migration sur base semée).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/CharacteristicVersionsTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement** : `record()` appelé dans la transaction de chaque Action, après l'écriture du modèle, avant l'audit.
- [ ] **Step 4: Run** + `vendor\bin\pest tests/Feature/Api/V1/Fleet tests/Feature/Api/V1/Drivers` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): versions datées des caractéristiques fixes`

### Task 2: Lecture d'une ressource à une date

**Files:**
- Create: `app/Modules/Resources/Services/ResourceHistory.php`, `app/Modules/Resources/DTOs/ResourceSnapshot.php`,
  `app/Http/Controllers/Api/V1/Resources/ResourceHistoryController.php`, `app/Http/Resources/Api/V1/Resources/ResourceSnapshotResource.php`
- Modify: `routes/api.php` (`GET resources/{resourceType}/{resourceId}/history?at=YYYY-MM-DD[THH:MM]`)
- Test: `tests/Feature/Api/V1/Resources/ResourceHistoryTest.php`

**Interfaces:**
- Produces: `ResourceHistory::at(ResourceType $type, string $resourceId, string $organizationId, CarbonImmutable $at): ResourceSnapshot`.
- Produces: `ResourceSnapshot { array $characteristics; list<array> $qualifications; array<string, string> $capacities; list<array> $workSlots; list<array> $costs; string $at }`
  — chaque liste filtrée par validité à la date `$at` (bornes incluses, R3 `ValidityPeriod`) ; `costs` vide sans `resources.costs.view`.
- Consumes: `CharacteristicVersions::at()` (tâche 1), `ResourceCapacities::of()` (R3), modèles R3–R5.

- [ ] **Step 1: Write the failing tests** : véhicule passé de 18 à 20 palettes le 2026-12-15, hayon attribué jusqu'au 2026-12-31 →
  `at=2026-12-10` rend 18 palettes et le hayon ; `at=2027-01-05` rend 20 palettes sans hayon ; sans permission coûts, `costs` est vide ;
  ressource d'une autre organisation → 404.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/ResourceHistoryTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): lecture d'une ressource à une date`

### Task 3: Instantané des ressources au départ d'une tournée

**Files:**
- Create: `database/migrations/2026_12_12_100200_create_tour_resource_snapshots_table.php`, `app/Modules/Tours/Models/TourResourceSnapshot.php`,
  `app/Modules/Tours/Actions/CaptureTourResources.php`
- Modify: `app/Modules/Tours/Actions/DepartTour.php` (appel dans sa transaction), `TourDetailResource.php` (`resources` lus depuis l'instantané quand il existe),
  `TourCostEstimate` (R5 : taux de l'instantané pour une tournée partie), `RollingCombination` appelé sur les valeurs de l'instantané pour une tournée partie
- Test: `tests/Feature/Api/V1/Tours/TourResourceSnapshotTest.php`

**Interfaces:**
- Produces: `tour_resource_snapshots` (`id`, `tour_id`, `resource_type`, `resource_id`, `role` string(16) `driver|crew|vehicle|trailer|handling_equipment`,
  `snapshot` json (= `ResourceSnapshot` sérialisé, coûts compris), `captured_at` datetime ; unique `(tour_id, resource_type, resource_id)`).
- Produces: `CaptureTourResources::execute(Tour $tour): void` — idempotent : un deuxième appel ne réécrit rien.

Règles : capture au **premier** passage en `in_progress` par `DepartTour` ; une tournée clôturée sans instantané (antérieure à R6) se lit comme aujourd'hui
(données courantes) ; l'instantané ne se modifie ni ne se supprime par l'API ; la rétention suit celle des tournées (aucune purge propre).

- [ ] **Step 1: Write the failing tests** : départ d'une tournée → un instantané par ressource avec le bon `role` ;
  modifier ensuite la charge utile du véhicule ne change pas `combination` de la fiche de cette tournée ;
  le coût estimé d'une tournée partie utilise l'ancien taux au km ; deuxième départ (reprise après synchronisation mobile) → pas de doublon.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours/TourResourceSnapshotTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** + `vendor\bin\pest tests/Feature/Api/V1/Tours tests/Feature/Mobile` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tours): instantané des ressources au départ`

### Task 4: Écrans web

**Files:**
- Create: `frontend/src/modules/resources/components/ResourceHistoryTab.tsx` (sélecteur de date, caractéristiques, aptitudes et capacités valables ce jour-là, liste des versions)
- Modify: fiches chauffeur, véhicule, remorque ; `TourDetailPage.tsx` (mention « Ressources figées au départ le … » quand l'instantané existe)
- Test: `ResourceHistoryTab.test.tsx` (changer la date recharge la vue ; mention « avant la première version connue » quand la date précède la première version)

- [ ] **Step 1: Write the failing tests.** **Step 2: Run** `npx vitest run src/modules/resources src/modules/tours` — Expected: FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): historique des ressources`

## Clôture du chantier Ressources
- [ ] Suite Pest complète, détachée (procédure de la mémoire projet), et `npx vitest run` complet : tout vert, résultats joints.
- [ ] Mettre à jour le glossaire : retirer les mentions d'absence du §4 dans le bilan d'écarts, et noter dans les « Questions ouvertes » ce qui reste hors périmètre
  (jours fériés, contraintes d'accès, agence des ressources, coût dans l'optimiseur, portail fournisseur).
- [ ] Revue de toute la branche avant toute proposition de fusion ; pas de push sans accord.

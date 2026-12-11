# R1 — Moyens de transport : véhicule complet, remorque, ensemble roulant

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** compléter le véhicule (permis, poids, dimensions, attelage), créer la remorque et calculer l'ensemble roulant d'une tournée.

**Architecture:** `trailers` vit dans le module `Fleet`, à côté de `vehicles`. Une tournée reçoit ses remorques par la table de liaison `tour_trailers`.
Le service pur `RollingCombination` additionne les capacités et combine les dimensions ; la liste des tournées, leur fiche et TomTom le consomment.

**Tech Stack / Spec / Global Constraints / Review Focus :** voir `2026-12-06-ressources-00-vue-ensemble.md` (s'appliquent à chaque tâche).

---

### Task 1: Caractéristiques complètes du véhicule (ALTER A1 — accord requis)

**Files:**
- Create: `database/migrations/2026_12_07_100000_add_characteristics_to_vehicles_table.php`
- Create: `app/Modules/Fleet/Enums/CouplingType.php`
- Modify: `app/Modules/Fleet/Models/Vehicle.php` (fillable, casts), `app/Modules/Fleet/DTOs/CreateVehicleData.php`, `UpdateVehicleData.php`
- Modify: `app/Http/Requests/Api/V1/Fleet/StoreVehicleRequest.php`, `UpdateVehicleRequest.php`, `app/Http/Resources/Api/V1/Fleet/VehicleDetailResource.php`
- Modify: `database/factories/Modules/Fleet/Models/VehicleFactory.php`
- Test: `tests/Feature/Api/V1/Fleet/VehicleCharacteristicsTest.php`

**Interfaces:**
- Produces: colonnes `license_category` string(8), `gross_weight_kg` unsignedInteger, `axle_weight_kg` unsignedInteger, `length_m` decimal(5,2),
  `width_m` decimal(4,2), `height_m` decimal(4,2), `floor_length_m` decimal(5,2), `coupling_type` string(32) — toutes nullables.
- Produces: `enum CouplingType: string { case Ball = 'ball'; case FifthWheel = 'fifth_wheel'; case Pin = 'pin'; }`
- API (camelCase) : `licenseCategory` (`B`, `C1`, `C`, `CE`, `C1E`, `BE`), `grossWeightKg`, `axleWeightKg`, `lengthM`, `widthM`, `heightM`, `floorLengthM`, `couplingType`.

- [ ] **Step 0: Obtenir l'accord explicite de l'utilisateur sur A1.** Sans accord : s'arrêter ici.
- [ ] **Step 1: Write the failing test**

```php
it('stores and returns the full characteristics of a vehicle', function (): void {
    $payload = [...$this->payload, 'licenseCategory' => 'C', 'grossWeightKg' => 19000, 'lengthM' => '9.50',
        'widthM' => '2.55', 'heightM' => '3.80', 'floorLengthM' => '7.20', 'couplingType' => 'pin'];
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->postJson('/api/v1/vehicles', $payload)
        ->assertCreated()->assertJsonPath('data.grossWeightKg', 19000)->assertJsonPath('data.heightM', '3.80')
        ->assertJsonPath('data.couplingType', 'pin');
});
it('rejects an unknown licence category', fn () => /* licenseCategory 'Z' → 422 sur licenseCategory */);
it('feeds TomTom with the weight and the dimensions', function (): void {
    $vehicle = Vehicle::factory()->forOrganization($this->organization)->create(['gross_weight_kg' => 19000, 'height_m' => '3.80']);
    expect(VehicleParameters::for($vehicle))->toMatchArray(['vehicleWeight' => '19000', 'vehicleHeight' => '3.80']);
});
```

- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Fleet/VehicleCharacteristicsTest.php` — Expected: FAIL (colonne inconnue).
- [ ] **Step 3: Migration** (`down()` supprime les 8 colonnes), enum, champs DTO/requêtes (règles : entiers ≥ 0, décimaux `numeric|min:0`, `Rule::enum(CouplingType::class)`), ressource.
  `VehicleParameters` ne change pas : il lit déjà ces noms de colonnes.
- [ ] **Step 4: Run** le test — Expected: PASS ; puis `vendor\bin\pest tests/Feature/Api/V1/Fleet tests/Feature/Planning` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(fleet): caractéristiques complètes du véhicule (permis, poids, dimensions, attelage)`

### Task 2: Remorques (CRUD)

**Files:**
- Create: `database/migrations/2026_12_07_100100_create_trailers_table.php`, `2026_12_07_100200_seed_trailer_type_for_existing_organizations.php`
- Create: `app/Modules/Fleet/Models/Trailer.php`, `Actions/{Create,Update,Delete}TrailerAction.php`, `DTOs/{Create,Update}TrailerData.php`,
  `Queries/TrailerListQuery.php`, `Exceptions/TrailerStillInUse.php`, `database/factories/Modules/Fleet/Models/TrailerFactory.php`
- Create: `app/Http/Controllers/Api/V1/Fleet/TrailerController.php`, `app/Http/Requests/Api/V1/Fleet/{List,Store,Update}TrailerRequest.php`,
  `app/Http/Resources/Api/V1/Fleet/Trailer{List,Detail}Resource.php`, `app/Policies/TrailerPolicy.php`
- Modify: `app/Modules/Types/Actions/SeedSystemTypes.php` (`'trailer' => 'Type de remorque'`), `app/Shared/Database/MorphMap.php` (`TRAILER = 'trailer'`),
  `routes/api.php` (`Route::apiResource('trailers', ...)` à côté de `vehicles`), `AuthServiceProvider`, `PermissionSeeder` (`trailers.view|create|update|delete`), `PermissionMenuMap`
- Test: `tests/Feature/Api/V1/Fleet/TrailerTest.php`

**Interfaces:**
- Produces: table `trailers` : `id`, `organization_id`, `provider_id` null, `trailer_type_id` (FK `type_items`), `code` string(64), `registration_number` string(32) unique,
  `coupling_type` string(32), `payload_capacity` decimal(12,3), `volume_capacity` decimal(12,4), `pallet_capacity` uint, `floor_length_m`, `length_m`, `width_m`,
  `height_m`, `gross_weight_kg` (mêmes types qu'en tâche 1, nullables), `status` string(32) ; unique `(organization_id, code)`.
- Produces: `Trailer::scopeInOrganization(Builder, string)`, `Trailer::provider()`, `Trailer::trailerType()` ; audit `trailer.created|updated|deleted`.

- [ ] **Step 1: Write the failing tests** — `creates a trailer of the active organization` (201, `data.couplingType`) ;
  `refuses a trailer type of another organization` (422 `trailerTypeId`) ; `hides the trailers of another organization` (404) ;
  `refuses to delete a trailer used by a tour` (409, message « Cette remorque est attelée à une tournée. ») — ce dernier s'active en tâche 3 (`->todo()` d'ici là).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Fleet/TrailerTest.php` — Expected: FAIL (route absente).
- [ ] **Step 3: Implement** en copiant le gabarit `Vehicle*` (guard `ProviderScopeGuard` pour le type et le fournisseur, audit en transaction).
  La migration de rattrapage appelle `SeedSystemTypes` pour chaque `organizations.id`.
- [ ] **Step 4: Run** le test — Expected: PASS.
- [ ] **Step 5: Commit** `feat(fleet): remorques`

### Task 3: Atteler des remorques à une tournée

**Files:**
- Create: `database/migrations/2026_12_07_100300_create_tour_trailers_table.php`, `app/Modules/Tours/Models/TourTrailer.php`
- Create: `app/Modules/Tours/Actions/AttachTrailerToTour.php`, `DetachTrailerFromTour.php`, `app/Http/Controllers/Api/V1/Tours/TourTrailerController.php`
- Modify: `app/Modules/Tours/Models/Tour.php` (`trailers(): BelongsToMany` ordonné par `position`), `routes/api.php`, `DeleteTrailerAction` (refus si attelée)
- Test: `tests/Feature/Api/V1/Tours/TourTrailerTest.php`

**Interfaces:**
- Produces: table `tour_trailers` : `id`, `tour_id`, `trailer_id`, `position` tinyint unsigned ; unique `(tour_id, trailer_id)` et `(tour_id, position)`.
- Produces: `AttachTrailerToTour::execute(Tour $tour, string $trailerId, AuditContext $context): TourTrailer` ; `DetachTrailerFromTour::execute(Tour, Trailer, AuditContext): void`.
- Routes : `POST tours/{tour}/trailers` `{trailerId}` (201), `DELETE tours/{tour}/trailers/{trailer}` (204) ; permission `tours.update`.

Règles (422 sur `trailerId`, message entre guillemets) :
- tournée sans véhicule → « Affectez d'abord un véhicule à la tournée. »
- `trailer.coupling_type` différent de `vehicle.coupling_type` (ou véhicule sans attelage) → « Cette remorque ne peut pas être tractée par ce véhicule. »
- fournisseur de la tournée défini et différent → même règle et même message que `TourScopeGuard::vehicle`.
- déjà 2 remorques → « Un ensemble roulant compte au plus deux remorques. »
- remorque sur une autre tournée non annulée du même `tour_date` → « Cette remorque est déjà attelée à la tournée {numéro}. »
- tournée `completed` ou `cancelled` → « Cette tournée est clôturée : son ensemble roulant ne change plus. »
- Audit `tour.trailer_attached` / `tour.trailer_detached`. `position` = prochaine libre.

- [ ] **Step 1: Write the failing tests** : une ligne par règle ci-dessus + `attaches a compatible trailer at position 1` + `detaches it`.
  Réactiver le test `todo` de la tâche 2.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours/TourTrailerTest.php tests/Feature/Api/V1/Fleet/TrailerTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement** migration, modèle, Actions, contrôleur, routes.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tours): atteler des remorques à une tournée`

### Task 4: Ensemble roulant (capacités, dimensions, TomTom)

**Files:**
- Create: `app/Modules/Fleet/Services/RollingCombination.php`, `app/Modules/Fleet/DTOs/CombinationSpec.php`
- Modify: `app/Http/Resources/Api/V1/Tours/TourListResource.php:156` (`vehicleCapacity` = capacité de l'ensemble), `TourDetailResource.php` (`combination`),
  `app/Modules/Tours/Queries/TourListQuery.php` (eager load `trailers`), `app/Modules/Planning/TomTom/VehicleParameters.php`, `app/Modules/Planning/Schedule/TourScheduleInputs.php:70`
- Test: `tests/Unit/Fleet/RollingCombinationTest.php`, `tests/Feature/Api/V1/Tours/TourVehicleCapacityTest.php` (compléter)

**Interfaces:**
- Produces: `final readonly class CombinationSpec { string $payloadKg; string $volumeM3; int $pallets; ?string $floorLengthM; ?int $grossWeightKg; ?int $axleWeightKg; ?string $lengthM; ?string $widthM; ?string $heightM; }`
- Produces: `RollingCombination::of(Vehicle $vehicle, iterable<Trailer> $trailers): CombinationSpec` (pur, sans requête).
- Produces: `VehicleParameters::forCombination(?CombinationSpec $spec): array` ; `for(?Vehicle)` devient `forCombination(RollingCombination::of($v, []))`.

Règles : capacités, plancher, poids total **additionnés** (`bcadd`, échelle 3 pour kg, 4 pour m³, 2 pour m) ; longueur additionnée ;
largeur et hauteur = **maximum** ; essieu = maximum. Une valeur inconnue (null) sur un élément rend `null` la somme concernée (jamais une somme partielle) ; le maximum ignore les null.

- [ ] **Step 1: Write the failing tests**

```php
it('sums the capacities and lengths and keeps the widest and highest', function (): void {
    $v = Vehicle::factory()->make(['payload_capacity' => 12000, 'volume_capacity' => 40, 'pallet_capacity' => 18, 'length_m' => '7.00', 'height_m' => '3.50', 'gross_weight_kg' => 19000]);
    $t = Trailer::factory()->make(['payload_capacity' => 8000, 'volume_capacity' => 30, 'pallet_capacity' => 14, 'length_m' => '8.00', 'height_m' => '3.90', 'gross_weight_kg' => 10000]);
    $spec = RollingCombination::of($v, [$t]);
    expect($spec->payloadKg)->toBe('20000.000')->and($spec->pallets)->toBe(32)->and($spec->lengthM)->toBe('15.00')
        ->and($spec->heightM)->toBe('3.90')->and($spec->grossWeightKg)->toBe(29000);
});
it('gives no total weight when one element has none', fn () => /* gross_weight_kg null sur la remorque → grossWeightKg null */);
it('lists a tour with the capacity of its whole combination', fn () => /* vehicleCapacity.pallets = 32 */);
it('sends the combination height to TomTom', fn () => /* TourScheduleInputs → vehicleParameters.vehicleHeight = '3.90' */);
```

- [ ] **Step 2: Run** `vendor\bin\pest tests/Unit/Fleet/RollingCombinationTest.php tests/Feature/Api/V1/Tours/TourVehicleCapacityTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement**, puis invalider l'estimation de route quand une remorque est attelée ou détachée : `RouteEstimateInvalidator::tours([$tour->id])`
  dans `AttachTrailerToTour` et `DetachTrailerFromTour`, et, dans `UpdateTrailerAction`, `RouteEstimateInvalidator::tours(<ids des tournées où elle est attelée, via tour_trailers>)`.
- [ ] **Step 4: Run** les tests + `vendor\bin\pest tests/Feature/Planning tests/Feature/Api/V1/Tours` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(fleet): ensemble roulant (capacités, dimensions, TomTom)`

### Task 5: Écrans web

**Files:**
- Modify: `frontend/src/modules/vehicles/components/VehicleForm.tsx`, `VehicleCapacitySummary.tsx`, `types/vehicle.ts`
- Create: `frontend/src/modules/trailers/` (`api/trailers.api.ts`, `hooks/useTrailers.ts`, `types/trailer.ts`, `components/TrailerForm.tsx`, `pages/Trailer{List,Create,Edit,Detail}Page.tsx`)
- Create: `frontend/src/modules/tours/components/TourCombinationPanel.tsx` (liste des remorques, ajout, retrait, capacités et dimensions de l'ensemble)
- Modify: routeur et menu (entrée « Remorques » sous la flotte, permission `trailers.view`), `TourDetailPage.tsx`
- Test: `frontend/src/modules/trailers/pages/TrailerListPage.test.tsx`, `frontend/src/modules/tours/components/TourCombinationPanel.test.tsx`

- [ ] **Step 1: Write the failing tests** — liste des remorques (colonnes code, immatriculation, attelage, palettes) ; le panneau affiche « 32 palettes » pour l'ensemble
  et le message d'erreur du serveur quand l'attelage est refusé.
- [ ] **Step 2: Run** `npx vitest run src/modules/trailers src/modules/tours/components/TourCombinationPanel.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** en calquant `vehicles/`.
- [ ] **Step 4: Run** les tests + `npx vitest run src/modules/vehicles src/modules/tours` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): remorques et ensemble roulant`

## Hors périmètre R1
Le portail fournisseur reste inchangé : il continue d'éditer ses véhicules avec les champs d'avant, et l'ouverture des remorques au portail sera une phase dédiée.
La comparaison avec les contraintes d'accès du lieu (§3) viendra avec ces contraintes.

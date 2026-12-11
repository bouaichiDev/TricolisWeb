# R3 — Habilitations, équipements, engins de manutention, capacités configurables

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** le tenant décrit ce que chaque ressource sait faire (habilitation), porte (équipement, ex. hayon) ou contient (capacité, unités libres), avec un niveau et une validité ;
une prestation qui exige une aptitude n'est confiée qu'à une tournée qui la possède.

**Architecture:** nouveau module `app/Modules/Resources` : socle morph (`ResourceType`, `ResourceResolver`, `ValidityPeriod`), référentiel `qualifications`
(habilitations **et** équipements, distingués par `kind`), attributions datées, unités de mesure, capacités datées, engins de manutention.
Le service `Eligibility` juge une prestation face à l'ensemble de la tournée (chauffeur + équipage, véhicule + remorques + engins).

**Tech Stack / Spec / Global Constraints / Review Focus :** voir `2026-12-06-ressources-00-vue-ensemble.md`. Prérequis : R1 et R2 livrées.

---

### Task 1: Socle des ressources

**Files:**
- Create: `app/Modules/Resources/Enums/ResourceType.php`, `Services/ResourceResolver.php`, `Support/ValidityPeriod.php`, `Support/DatedRows.php`
- Test: `tests/Unit/Resources/ValidityPeriodTest.php`, `tests/Feature/Api/V1/Resources/ResourceResolverTest.php`

**Interfaces:**
- Produces: `enum ResourceType: string { case Driver = 'driver'; case Vehicle = 'vehicle'; case Trailer = 'trailer'; case HandlingEquipment = 'handling_equipment'; }`
  avec `modelClass(): string` et `isTransport(): bool` (vrai pour véhicule, remorque, engin).
- Produces: `ResourceResolver::find(ResourceType $type, string $id, string $organizationId): Model` → `ModelNotFoundException` (404) si autre organisation.
- Produces: `ValidityPeriod::fromNullable(?string $from, ?string $to)`, `covers(CarbonInterface $date): bool` (bornes incluses, null = ouvert), `overlaps(self $other): bool`.
- Produces: `DatedRows::assertNoOverlap(Builder $sameElement, ValidityPeriod $period, ?string $ignoreId, string $field): void` → 422 sur `$field`,
  « Une autre période de validité couvre déjà ces dates. ».

- [ ] **Step 1: Write the failing tests** : `covers` vrai le jour de `valid_to`, faux le lendemain ; deux périodes ouvertes se chevauchent ;
  `ResourceResolver` sur un véhicule d'une autre organisation lève une 404.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Unit/Resources tests/Feature/Api/V1/Resources` — Expected: FAIL.
- [ ] **Step 3: Implement.** `HANDLING_EQUIPMENT = 'handling_equipment'` ajouté au `MorphMap` (classe créée en tâche 4 : déclarer la constante seulement ici).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): socle des ressources (type, résolution, validité)`

### Task 2: Unités de mesure et capacités configurables

**Files:**
- Create: `database/migrations/2026_12_09_100000_create_capacity_tables.php` (`measurement_units`, `resource_capacities`)
- Create: `app/Modules/Resources/Models/{MeasurementUnit,ResourceCapacity}.php`, `Enums/UnitDimension.php`, `Services/ResourceCapacities.php`,
  `Actions/SeedSystemResourceReferentials.php`, Actions `{Create,Update,Delete}MeasurementUnit`, `{Set,Update,Remove}ResourceCapacity`, contrôleurs, requêtes, ressources
- Test: `tests/Feature/Api/V1/Resources/ResourceCapacityTest.php`, `tests/Unit/Resources/ResourceCapacitiesTest.php`

**Interfaces:**
- Produces: `measurement_units` (`id`, `organization_id`, `code` string(32), `name`, `symbol` string(16), `dimension` string(16) `weight|volume|length|count|time`,
  `is_system` bool, `status` ; unique `(organization_id, code)`). Unités système : `kg`, `m3`, `pallet`, `floor_m`, `hour`.
- Produces: `resource_capacities` (`id`, `organization_id`, `resource_type`, `resource_id`, `unit_id`, `value` decimal(14,4), `level` tinyint null,
  `valid_from` date null, `valid_to` date null, `created_by`, `created_at`).
- Produces: `ResourceCapacities::of(Model $resource, CarbonInterface $date): array<string, string>` (code d'unité → valeur) :
  `kg`, `m3`, `pallet`, `floor_m` lus dans les colonnes de `vehicles`/`trailers`, plus les lignes valides à `$date`.
- Routes : `apiResource('measurement-units')` ; `GET|POST resources/{resourceType}/{resourceId}/capacities` ; `PATCH|DELETE resource-capacities/{resourceCapacity}`.

Règles (422) : une unité système ne se modifie ni ne se supprime ; une capacité dans `kg`, `m3`, `pallet` ou `floor_m` sur un véhicule ou une remorque est refusée
(« Cette capacité se règle sur la fiche du véhicule. ») ; pas de chevauchement par ressource et unité ; une unité utilisée ne se supprime pas (409).

- [ ] **Step 1: Write the failing tests** : unité « Rolls » (`count`) créée puis capacité de 12 rolls sur une remorque ; `of()` à une date hors validité ne la rend pas ;
  `of()` rend `pallet` depuis la colonne ; refus `kg` sur un véhicule ; refus de supprimer `kg`.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Unit/Resources tests/Feature/Api/V1/Resources/ResourceCapacityTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.** `SeedSystemResourceReferentials::execute(string $organizationId): void` crée les 5 unités système ;
  appelée par `CreateOrganization` et `ProvisionOrganization` juste après `SeedSystemTypes`, et par une migration de rattrapage pour chaque organisation.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): unités de mesure et capacités configurables`

### Task 3: Habilitations et équipements (référentiel + attributions)

**Files:**
- Create: `database/migrations/2026_12_09_100200_create_qualifications_tables.php` (`qualifications`, `resource_qualifications`)
- Create: `app/Modules/Resources/Models/{Qualification,ResourceQualification}.php`, `Enums/{QualificationKind,QualificationTarget}.php`,
  `Actions/{CreateQualification,UpdateQualification,DeleteQualification,GrantQualification,UpdateGrantedQualification,RevokeQualification}.php`
- Create: `app/Http/Controllers/Api/V1/Resources/{QualificationController,ResourceQualificationController}.php`, requêtes et ressources associées,
  `app/Policies/QualificationPolicy.php`, factories
- Create: `database/migrations/2026_12_09_100300_seed_tail_lift_qualification.php` ; Modify: `SeedSystemResourceReferentials` (tâche 2)
- Modify: `routes/api.php`, `AuthServiceProvider`, `PermissionSeeder` (`qualifications.manage`, `resources.qualifications.grant`), `PermissionMenuMap`
- Test: `tests/Feature/Api/V1/Resources/QualificationTest.php`, `ResourceQualificationTest.php`

**Interfaces:**
- Produces: `qualifications` (`id`, `organization_id`, `code` string(64), `name`, `kind` string(16) `skill|equipment`, `target` string(16) `person|transport`,
  `max_level` tinyint null (null = sans niveau), `value_unit_id` null (FK `measurement_units`, tâche 2), `status` ; unique `(organization_id, code)`).
- Produces: `resource_qualifications` (`id`, `organization_id`, `resource_type`, `resource_id`, `qualification_id`, `level` tinyint null, `value` decimal(12,3) null,
  `valid_from` date null, `valid_to` date null, `created_by`, `created_at` ; index `(resource_type, resource_id)`).
- Routes : `apiResource('qualifications')` ; `GET|POST resources/{resourceType}/{resourceId}/qualifications` ; `PATCH|DELETE resource-qualifications/{resourceQualification}`.
- Produces: `GrantQualification::execute(ResourceType $type, string $resourceId, GrantQualificationData $data, AuditContext $context): ResourceQualification`.

Règles (422) : `kind = skill` ⇒ `target = person` ; `kind = equipment` ⇒ `target = transport` ; une aptitude `person` ne s'attribue qu'à un `driver`,
une `transport` qu'à un véhicule, une remorque ou un engin (« Cette aptitude ne s'applique pas à ce type de ressource. ») ;
`level` obligatoire et `1..max_level` si `max_level` non null, interdit sinon ; `value` obligatoire si `value_unit_id` non null ; `valid_to >= valid_from` ;
pas de chevauchement pour la même ressource et la même aptitude (`DatedRows`). Supprimer une aptitude attribuée ou exigée → 409 « Cette aptitude est encore attribuée ou exigée. ».
Aptitudes système semées pour chaque organisation : `tail_lift` « Hayon élévateur », `equipment`, `transport`, unité `kg` ;
et un permis par catégorie de R1 : `license_b`, `license_be`, `license_c1`, `license_c1e`, `license_c`, `license_ce` (« Permis C »…), `skill`, `person`, sans niveau.

- [ ] **Step 1: Write the failing tests** : une ligne par règle + `grants the tail lift with a 750 kg lifting capacity to a vehicle` + `lists the grants of a driver`
  + `returns 404 for a resource of another organization`.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources` — Expected: FAIL.
- [ ] **Step 3: Implement.** `SeedSystemResourceReferentials` crée aussi `tail_lift` et les six permis ; la migration de rattrapage l'exécute pour chaque organisation.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): habilitations et équipements datés`

### Task 4: Engins de manutention et capacité réelle de la tournée

**Files:**
- Create: `database/migrations/2026_12_09_100400_create_handling_equipment_tables.php` (`handling_equipment`, `tour_handling_equipment`)
- Create: `app/Modules/Resources/Models/HandlingEquipment.php`, Actions CRUD, `app/Modules/Tours/Actions/{Load,Unload}HandlingEquipment.php`,
  `app/Modules/Tours/Services/TourCapacity.php`, contrôleurs, requêtes, ressources, policy, factory
- Modify: `SeedSystemTypes` (`'handling_equipment' => "Type d'engin de manutention"` + rattrapage), `routes/api.php`, `PermissionSeeder` (`handling_equipment.view|create|update|delete`),
  `TourDetailResource.php` (`capacities`, `handlingEquipment`)
- Test: `tests/Feature/Api/V1/Resources/HandlingEquipmentTest.php`, `tests/Feature/Api/V1/Tours/TourCapacityTest.php`

**Interfaces:**
- Produces: `handling_equipment` (`id`, `organization_id`, `depot_id` null, `handling_type_id` (FK `type_items`), `code`, `name`, `serial_number` null,
  `weight_kg` uint, `occupied_volume_m3` decimal(8,4) défaut 0, `occupied_floor_m` decimal(5,2) défaut 0, `status`) ;
  `tour_handling_equipment` (`id`, `tour_id`, `handling_equipment_id` ; unique `(tour_id, handling_equipment_id)`).
- Produces: `TourCapacity::of(Tour $tour): array<string, string>` = somme `ResourceCapacities::of()` du véhicule et des remorques à `tour_date`,
  **moins** `kg` (poids), `m3` et `floor_m` occupés par les engins embarqués ; jamais négatif (plancher 0).
- Routes : `POST tours/{tour}/handling-equipment` `{handlingEquipmentId}` ; `DELETE tours/{tour}/handling-equipment/{handlingEquipment}`.

Règles : un engin sur une autre tournée non annulée du même jour → 422 ; tournée clôturée → 422 ; un engin embarqué ne se supprime pas (409).
L'engin porte ses propres aptitudes (`kind = equipment`) : un monte-charge se déclare comme engin **et** reçoit l'aptitude « Monte-charge ».

- [ ] **Step 1: Write the failing tests** : véhicule 18 palettes + 40 m³ + transpalette de 0,5 m³ → `capacities.m3 = '39.5000'` ;
  engin déjà embarqué ailleurs → 422 ; suppression d'un engin embarqué → 409.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/HandlingEquipmentTest.php tests/Feature/Api/V1/Tours/TourCapacityTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): engins de manutention et capacité réelle de la tournée`

### Task 5: Exigences des prestations et contrôle d'éligibilité

**Files:**
- Create: `database/migrations/2026_12_09_100500_create_service_requirements_table.php`, `app/Modules/Resources/Models/ServiceRequirement.php`,
  `app/Modules/Resources/Actions/SyncServiceRequirements.php`, `Services/Eligibility.php`, `DTOs/EligibilityResult.php`, `Exceptions/NotEligible.php`
- Modify: `AssignOrderServiceToTourStopAction.php:31`, `CreateTourAction.php`, `UpdateTourAction.php` (changement de `driverId`/`vehicleId`), `DetachTrailerFromTour`, `RemoveTourCrewMember`,
  `Unload/LoadHandlingEquipment`, `routes/api.php` (`PUT services/{service}/requirements`), `app/Http/Resources/Api/V1/Orders/ServiceResource.php` (`requirements`)
- Test: `tests/Feature/Api/V1/Resources/EligibilityTest.php`

**Interfaces:**
- Produces: `service_requirements` (`id`, `service_id`, `qualification_id`, `min_level` tinyint null, `min_value` decimal(12,3) null ; unique `(service_id, qualification_id)`).
- Produces: `Eligibility::forService(OrderService $orderService, Tour $tour): EligibilityResult` ; `Eligibility::forTour(Tour $tour): EligibilityResult` (toutes ses prestations).
- Produces: `EligibilityResult { bool $ok; list<array{qualificationCode: string, name: string, reason: 'absent'|'level'|'value'|'expired'}> $missing }`.

Règle : une exigence `person` est remplie par le chauffeur **ou** un équipier ; `transport` par le véhicule, une remorque **ou** un engin embarqué ;
l'attribution doit être valide à `tour_date`, de niveau ≥ `min_level` et de valeur ≥ `min_value`. Échec → 422 `NotEligible` sur le champ modifié,
message « Prestation {numéro} : exige {nom} ({raison}). » (raisons : « absent de la tournée », « niveau insuffisant », « capacité insuffisante », « expiré à cette date »).

Permis : `Eligibility::driverLicence(Tour $tour): EligibilityResult` — si `vehicle.license_category` est renseignée, le **chauffeur principal** doit avoir
`license_<catégorie en minuscules>` valide à `tour_date` ; sinon 422 sur `driverId` (ou `vehicleId` si c'est le véhicule qui change),
« Le chauffeur n'a pas le permis {catégorie} exigé par ce véhicule. ». Appelé par `CreateTourAction` et `UpdateTourAction`. Sans catégorie sur le véhicule : pas de contrôle.

- [ ] **Step 1: Write the failing tests** : livraison exigeant `tail_lift ≥ 500 kg` refusée sur un véhicule sans hayon, acceptée avec un hayon de 750 kg,
  refusée avec 400 kg (`value`) ; acceptée si le hayon est sur la **remorque** ; montage exigeant l'habilitation « Montage » niveau 2 acceptée si l'**aide** l'a ;
  habilitation `valid_to = tour_date` acceptée, `valid_to = tour_date - 1` refusée (`expired`) ;
  `PATCH tours/{id}` qui remplace le véhicule par un véhicule sans hayon → 422 sur `vehicleId` (Review Focus n° 2) ;
  véhicule `C` et chauffeur avec seulement `license_b` → 422 `driverId` ; même chauffeur avec `license_c` expiré la veille → 422 ; véhicule sans catégorie → accepté.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/EligibilityTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement** ; l'appel à `Eligibility` se fait **dans** la transaction de chaque Action, avant l'écriture.
- [ ] **Step 4: Run** + `vendor\bin\pest tests/Feature/Api/V1/Tours tests/Feature/Planning` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): exigences des prestations et contrôle d'éligibilité`

### Task 6: Écrans web

**Files:**
- Create: `frontend/src/modules/qualifications/`, `frontend/src/modules/measurementUnits/`, `frontend/src/modules/handlingEquipment/` (liste, formulaire, pages)
- Create: `frontend/src/modules/resources/components/{ResourceQualificationsTab,ResourceCapacitiesTab}.tsx` (onglet réutilisé sur les fiches chauffeur, véhicule, remorque, engin)
- Modify: fiches `DriverDetailPage.tsx` (retirer la mention « relèvent d'autres phases »), `VehicleDetailPage.tsx`, `TrailerDetailPage.tsx` ; fiche prestation (`services/`) : exigences ;
  `TourCombinationPanel.tsx` : engins embarqués et capacités nettes
- Test: `ResourceQualificationsTab.test.tsx` (niveau masqué si l'aptitude n'en a pas, validité affichée « sans limite » si vide), `TourCombinationPanel.test.tsx` (capacité nette)

- [ ] **Step 1: Write the failing tests.**
- [ ] **Step 2: Run** `npx vitest run src/modules/resources src/modules/qualifications src/modules/tours` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): habilitations, équipements, capacités et engins`

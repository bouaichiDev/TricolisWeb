# R4 — Disponibilités et indisponibilités exceptionnelles

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** savoir quand chaque ressource peut être planifiée (horaires de travail, jours travaillés) et quand elle ne le peut pas (congé, maladie, entretien, panne),
et refuser d'affecter à une tournée une ressource indisponible.

**Architecture:** deux tables morph du module `Resources` : `resource_work_schedules` (plages hebdomadaires datées) et `resource_unavailabilities` (périodes ponctuelles).
Le service `Availability` répond pour une ressource et un intervalle ; les Actions de tournée l'appellent avant d'écrire. Une vue « planning » expose le tout pour une date.
`driver_activities` (temps réellement déclarés) n'est pas touché.

**Tech Stack / Spec / Global Constraints / Review Focus :** voir `2026-12-06-ressources-00-vue-ensemble.md`. Prérequis : R1, R2, R3 (tâche 1 : `ResourceType`, `ResourceResolver`, `ValidityPeriod`).

## Règles de temps (à respecter dans chaque tâche)
- Les plages de travail sont des **heures murales** du fuseau de l'organisation (`organizations.timezone`, ex. `Africa/Casablanca`).
- `tours.planned_start_at` / `planned_end_at` sont aussi des heures murales : les relire avec `TourScheduleInputs::wall($value, $timezone)`.
- Les indisponibilités sont stockées en **UTC** (`datetime`), reçues et rendues en ISO 8601 avec décalage, converties dans le fuseau de l'organisation pour la comparaison.
- Tournée sans heures prévues : l'intervalle testé est la journée `tour_date` de 00:00 à 24:00 (heure murale).
- Plage dont `ends_at <= starts_at` : elle **passe minuit** et finit le lendemain (cas des tournées de nuit, déjà gérées par `DriverNightShiftTest`).

---

### Task 1: Horaires de travail

**Files:**
- Create: `database/migrations/2026_12_10_100000_create_resource_work_schedules_table.php`, `app/Modules/Resources/Models/ResourceWorkSchedule.php`,
  `app/Modules/Resources/Actions/SyncWorkSchedule.php`, `app/Http/Controllers/Api/V1/Resources/WorkScheduleController.php`, requête et ressource
- Modify: `routes/api.php`, `PermissionSeeder` (`resources.availability.view`, `resources.availability.manage`), `PermissionMenuMap`
- Test: `tests/Feature/Api/V1/Resources/WorkScheduleTest.php`

**Interfaces:**
- Produces: `resource_work_schedules` (`id`, `organization_id`, `resource_type`, `resource_id`, `weekday` tinyint 1..7 (ISO, 1 = lundi), `starts_at` time, `ends_at` time,
  `valid_from` date null, `valid_to` date null ; index `(resource_type, resource_id, weekday)`).
- Produces: `SyncWorkSchedule::execute(ResourceType $type, string $resourceId, array $slots, AuditContext $context): Collection` —
  remplace toutes les plages de la ressource pour la période de validité donnée ; `$slots` = `list<array{weekday: int, startsAt: 'HH:MM', endsAt: 'HH:MM'}>`.
- Routes : `GET|PUT resources/{resourceType}/{resourceId}/work-schedule` `{validFrom, validTo, slots: [...]}`.

Règles (422 sur `slots`) : plusieurs plages par jour autorisées, sans chevauchement entre elles le même jour ; `startsAt == endsAt` interdit ;
une période de validité ne chevauche pas une autre période déjà saisie (`DatedRows`). Audit `resource.work_schedule_synced` (anciennes et nouvelles plages).

- [ ] **Step 1: Write the failing tests** : lundi 07:00–12:00 et 13:00–17:00 acceptés ; 07:00–12:00 et 11:00–15:00 le même jour refusés ;
  plage 22:00–06:00 acceptée (passe minuit) ; deux horaires de validité qui se chevauchent refusés ; ressource d'une autre organisation → 404.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/WorkScheduleTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): horaires de travail des ressources`

### Task 2: Indisponibilités exceptionnelles

**Files:**
- Create: `database/migrations/2026_12_10_100100_create_resource_unavailabilities_table.php`, `app/Modules/Resources/Models/ResourceUnavailability.php`,
  Actions `{Declare,Update,Cancel}Unavailability`, contrôleur, requêtes, ressource
- Modify: `SeedSystemTypes` (`'unavailability_reason' => "Motif d'indisponibilité"`) + rattrapage qui crée aussi les valeurs `leave` « Congé », `sick` « Maladie »,
  `maintenance` « Entretien », `breakdown` « Panne » pour chaque organisation
- Test: `tests/Feature/Api/V1/Resources/UnavailabilityTest.php`

**Interfaces:**
- Produces: `resource_unavailabilities` (`id`, `organization_id`, `resource_type`, `resource_id`, `starts_at` datetime, `ends_at` datetime, `reason_id` (FK `type_items`),
  `comment` text null, `created_by`, `created_at`, `cancelled_by` null, `cancelled_at` null ; index `(resource_type, resource_id, starts_at)`).
- Produces: `DeclareUnavailability::execute(ResourceType $type, string $resourceId, UnavailabilityData $data, AuditContext $context): UnavailabilityOutcome`
  où `UnavailabilityOutcome { ResourceUnavailability $unavailability; list<array{tourId: string, tourNumber: string}> $affectedTours }`.
- Routes : `GET|POST resources/{resourceType}/{resourceId}/unavailabilities` ; `PATCH resource-unavailabilities/{id}` ; `POST resource-unavailabilities/{id}/cancel`.
  La réponse de création porte `meta.affectedTours`.

Règles : `ends_at > starts_at` (422) ; motif du référentiel de l'organisation (422) ; chevauchement avec une autre indisponibilité **non annulée** de la même ressource → 422 ;
création **acceptée** même si la ressource est sur une tournée (décision n° 3) : les tournées touchées (non annulées, non clôturées) sont renvoyées dans `affectedTours`.
On annule, on ne supprime pas (traçabilité). Audit `resource.unavailability_declared|updated|cancelled`.

- [ ] **Step 1: Write the failing tests** : panne du véhicule de 10:00 à 18:00 (UTC+1) sur une tournée de 08:00–16:00 ce jour → 201 et `meta.affectedTours[0].tourNumber` ;
  motif d'une autre organisation → 422 ; annulation conserve la ligne avec `cancelledAt` ; stockage UTC vérifié en base (`starts_at = 09:00:00`).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Resources/UnavailabilityTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): indisponibilités exceptionnelles`

### Task 3: Service de disponibilité

**Files:**
- Create: `app/Modules/Resources/Services/Availability.php`, `app/Modules/Resources/DTOs/AvailabilityResult.php`, `app/Modules/Resources/Services/TourWindow.php`
- Test: `tests/Feature/Resources/AvailabilityServiceTest.php`

**Interfaces:**
- Produces: `TourWindow::of(Tour $tour): array{0: CarbonImmutable, 1: CarbonImmutable}` (heures murales relues dans le fuseau ; journée entière sans heures ; fin < début ⇒ fin + 1 jour).
- Produces: `Availability::check(ResourceType $type, Model $resource, CarbonImmutable $from, CarbonImmutable $to, ?string $ignoreTourId = null): AvailabilityResult`.
- Produces: `AvailabilityResult { bool $available; list<array{kind: 'outside_schedule'|'unavailable'|'busy', label: string, from: string, to: string}> $conflicts }`.

Règles :
- `outside_schedule` : la ressource a **au moins une** plage valide à cette date et l'intervalle n'est pas entièrement couvert par l'union des plages
  (plage de la veille qui passe minuit comprise). Aucune plage valide ⇒ disponible (décision n° 2).
- `unavailable` : une indisponibilité non annulée chevauche l'intervalle ; `label` = nom du motif.
- `busy` : la ressource est chauffeur, équipier, véhicule, remorque ou engin d'une autre tournée non annulée dont `TourWindow` chevauche l'intervalle ; `label` = numéro de tournée.
- Les jours fériés (§3) ne sont pas traités ici : le calendrier n'existe pas encore. Prévoir le `kind` `holiday` dans le type, sans l'émettre.

- [ ] **Step 1: Write the failing tests** : disponible sans horaire saisi ; `outside_schedule` à 18:00 pour une plage 07:00–17:00 ;
  plage 22:00–06:00 du lundi qui couvre mardi 04:00 ; `unavailable` avec le libellé « Panne » ; `busy` avec le numéro de l'autre tournée ;
  `$ignoreTourId` évite de se signaler soi-même ; jour de changement d'heure sans décalage d'une heure
  (organisation en `Europe/Zurich`, dimanche 2026-03-29, plage 07:00–17:00, tournée 08:00–16:00 → disponible).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Resources/AvailabilityServiceTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(resources): service de disponibilité`

### Task 4: Refus à l'affectation

**Files:**
- Create: `app/Modules/Tours/Services/TourResourceAvailability.php`, `app/Modules/Resources/Exceptions/ResourceUnavailable.php`
- Modify: `CreateTourAction.php`, `UpdateTourAction.php` (driver, vehicle, heures, date), `AttachTrailerToTour`, `AddTourCrewMember`, `AssignTeamToTour`, `LoadHandlingEquipment`
- Test: `tests/Feature/Api/V1/Tours/TourAvailabilityTest.php`

**Interfaces:**
- Consumes: `Availability::check()`, `TourWindow::of()` (tâche 3).
- Produces: `TourResourceAvailability::assert(Tour $tour, ResourceType $type, Model $resource, string $field): void` → 422 sur `$field`,
  message « {nom} n'est pas disponible : {label} ({de}–{à}). » (premier conflit ; tous dans `errors.{field}`).
- Produces: `TourResourceAvailability::assertAll(Tour $tour): void` (toutes les ressources de la tournée, utilisé quand date ou heures changent).

- [ ] **Step 1: Write the failing tests** : affecter un chauffeur en congé → 422 `driverId` avec « Congé » ; déplacer une tournée à une date où son véhicule est en panne → 422 `tourDate` ;
  atteler une remorque déjà prise par une tournée qui chevauche → 422 `trailerId` ; ressource sans horaire ni indisponibilité → acceptée (non-régression des tests Tours existants).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours/TourAvailabilityTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement** : appel dans la transaction, avant l'écriture. Les contrôles « même jour » de R1, R2 et R3 (remorque, équipier, engin) sont remplacés par `busy`.
- [ ] **Step 4: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours tests/Feature/Planning tests/Feature/Mobile` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tours): refuser une ressource indisponible`

### Task 5: Vue de disponibilité pour la planification

**Files:**
- Create: `app/Http/Controllers/Api/V1/Planning/ResourceAvailabilityController.php`, `app/Modules/Resources/Queries/ResourceDayQuery.php`, requête et ressource
- Test: `tests/Feature/Api/V1/Planning/ResourceAvailabilityTest.php`

**Interfaces:**
- Route : `GET planning/resource-availability?date=YYYY-MM-DD&type=driver|vehicle|trailer|handling_equipment&agencyId=` (permission `resources.availability.view`).
- Réponse : `data[]` = `{resourceType, resourceId, code, name, workSlots: [{from, to}], unavailabilities: [{from, to, reason}], tours: [{tourId, tourNumber, from, to}], availableNow: bool}`.
- Sans N+1 : 4 requêtes au plus quel que soit le nombre de ressources (vérifié par `DB::getQueryLog()`).

- [ ] **Step 1: Write the failing tests** : 3 chauffeurs (libre, en congé, sur une tournée) ; filtre par type ; nombre de requêtes ≤ 4 pour 30 ressources.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement.** **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(planning): disponibilité des ressources du jour`

### Task 6: Écrans web

**Files:**
- Create: `frontend/src/modules/resources/components/{WorkScheduleEditor,UnavailabilityList,UnavailabilityDialog}.tsx` (onglet « Disponibilités » des fiches chauffeur, véhicule, remorque, engin)
- Create: `frontend/src/modules/planning/components/ResourceAvailabilityStrip.tsx` (bandeau du jour dans le tableau de planification, ressources grisées si indisponibles)
- Modify: `DriverDetailPage.tsx`, `VehicleDetailPage.tsx`, `TrailerDetailPage.tsx`, page des engins ; `TourResourceFields.tsx` (affiche le message de refus du serveur)
- Test: `WorkScheduleEditor.test.tsx` (ajout de deux plages le lundi, refus visuel d'un chevauchement), `UnavailabilityDialog.test.tsx` (liste des tournées touchées après création)

- [ ] **Step 1: Write the failing tests.** **Step 2: Run** `npx vitest run src/modules/resources src/modules/planning` — Expected: FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): disponibilités des ressources`

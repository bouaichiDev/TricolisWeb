# R2 — Ressources humaines : chauffeurs internes, aides-chauffeurs, équipes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une personne peut appartenir au tenant ou à un sous-traitant, être chauffeur ou aide-chauffeur, faire partie d'une équipe, et une tournée a un équipage.

**Architecture:** `drivers` reste la table des personnes et reçoit un `kind` (`driver` | `helper`). L'équipe (`teams`, `team_members`) est un **modèle** réutilisable.
L'équipage d'une tournée (`tour_crew_members`) est une **copie** : affecter une équipe recopie ses membres, et modifier l'équipe ensuite ne change pas les tournées passées.
`tours.driver_id` reste le chauffeur principal.

**Tech Stack / Spec / Global Constraints / Review Focus :** voir `2026-12-06-ressources-00-vue-ensemble.md`.

---

### Task 1: Chauffeurs internes et aides-chauffeurs (ALTER A2 — accord requis)

**Files:**
- Create: `database/migrations/2026_12_08_100000_make_driver_provider_optional_and_add_kind.php`, `app/Modules/Drivers/Enums/DriverKind.php`
- Modify: `app/Modules/Drivers/Models/Driver.php`, `DTOs/{Create,Update}DriverData.php`, `Actions/CreateDriverAction.php`,
  `app/Http/Requests/Api/V1/Drivers/{Store,Update}DriverRequest.php`, `app/Http/Resources/Api/V1/Drivers/*Resource.php`,
  `app/Modules/Tours/Services/TourScopeGuard.php` (`driver()`), `database/factories/Modules/Drivers/Models/DriverFactory.php` (états `withoutProvider()`, `helper()`)
- Test: `tests/Feature/Api/V1/Drivers/DriverKindTest.php`

**Interfaces:**
- Produces: `enum DriverKind: string { case Driver = 'driver'; case Helper = 'helper'; }` ; colonne `drivers.kind` string(16) défaut `driver`.
- Produces: `drivers.provider_id` nullable ; unique `(organization_id, code)` à la place de `(provider_id, code)`.
  Calquer `2026_08_26_120000_make_vehicle_provider_optional.php`, y compris le `down()` qui refuse s'il reste des chauffeurs sans fournisseur.
- API : `kind` (`driver` | `helper`), `providerId` facultatif.

- [ ] **Step 0: Obtenir l'accord explicite de l'utilisateur sur A2.** Sans accord : s'arrêter ici.
- [ ] **Step 1: Write the failing tests**
  - `creates an internal driver without provider` (201, `data.providerId` null, `data.kind` `driver`) ;
  - `creates a helper` (`kind: helper`) ;
  - `refuses two people with the same code in the organization` (422 `code`, même sous deux fournisseurs différents) ;
  - `refuses a helper as the main driver of a tour` : `PATCH /api/v1/tours/{id}` avec `driverId` d'un aide → 422 `driverId`,
    « Un aide-chauffeur ne peut pas être le chauffeur principal d'une tournée. ».
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Drivers/DriverKindTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.** `TourScopeGuard::driver()` refuse `kind = helper`. Les tests existants `DriverTest` « creates a driver under a provider » restent verts.
- [ ] **Step 4: Run** `vendor\bin\pest tests/Feature/Api/V1/Drivers tests/Feature/Api/V1/Tours tests/Feature/Api/V1/ProviderPortal` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(drivers): chauffeurs internes et aides-chauffeurs`

### Task 2: Équipes

**Files:**
- Create: `database/migrations/2026_12_08_100100_create_teams_tables.php` (`teams`, `team_members`)
- Create: `app/Modules/Drivers/Models/{Team,TeamMember}.php`, `Actions/{CreateTeam,UpdateTeam,DeleteTeam,SyncTeamMembers}.php`, `DTOs/TeamData.php`, `Enums/TeamRole.php`
- Create: `app/Http/Controllers/Api/V1/Drivers/TeamController.php`, `app/Http/Requests/Api/V1/Drivers/{Store,Update}TeamRequest.php`,
  `app/Http/Resources/Api/V1/Drivers/TeamResource.php`, `app/Policies/TeamPolicy.php`, `database/factories/Modules/Drivers/Models/TeamFactory.php`
- Modify: `MorphMap` (`TEAM = 'team'`), `routes/api.php`, `AuthServiceProvider`, `PermissionSeeder` (`teams.view|create|update|delete`), `PermissionMenuMap`
- Test: `tests/Feature/Api/V1/Drivers/TeamTest.php`

**Interfaces:**
- Produces: `teams` (`id`, `organization_id`, `code` string(64), `name`, `status` string(32) ; unique `(organization_id, code)`) ;
  `team_members` (`id`, `team_id`, `driver_id`, `role` string(16) ; unique `(team_id, driver_id)` ; FK `cascadeOnDelete` sur `team_id` seulement).
- Produces: `enum TeamRole: string { case Lead = 'lead'; case Member = 'member'; }`
- Produces: `SyncTeamMembers::execute(Team $team, array $members, AuditContext $context): Team` où `$members` = `list<array{driverId: string, role: string}>` (remplace tout).
- API : `POST /teams` `{code, name, status, members: [{driverId, role}]}` ; `GET /teams/{team}` renvoie `members[]` avec `driverId`, `name`, `kind`, `role`.

Règles (422 sur `members`) : au plus **un** `lead`, et c'est un `kind = driver` (« Le responsable d'équipe doit être un chauffeur. ») ;
membres de l'organisation active ; pas deux fois la même personne. Supprimer une personne membre d'une équipe → refus 409 « Cette personne fait partie de l'équipe {code}. ».

- [ ] **Step 1: Write the failing tests** : création avec un responsable et un aide ; deux `lead` → 422 ; responsable aide → 422 ;
  membre d'une autre organisation → 422 ; suppression d'un chauffeur membre → 409 ; liste filtrée par organisation.
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Drivers/TeamTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement** (audit `team.created|updated|deleted`, `team.members_synced` avec anciens et nouveaux membres).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(drivers): équipes`

### Task 3: Équipage d'une tournée

**Files:**
- Create: `database/migrations/2026_12_08_100200_create_tour_crew_members_table.php`, `app/Modules/Tours/Models/TourCrewMember.php`
- Create: `app/Modules/Tours/Actions/{AddTourCrewMember,RemoveTourCrewMember,AssignTeamToTour}.php`, `app/Http/Controllers/Api/V1/Tours/TourCrewController.php`,
  `app/Http/Resources/Api/V1/Tours/TourCrewMemberResource.php`
- Modify: `app/Modules/Tours/Models/Tour.php` (`crewMembers(): HasMany`), `TourDetailResource.php` (`crew`), `routes/api.php`
- Test: `tests/Feature/Api/V1/Tours/TourCrewTest.php`

**Interfaces:**
- Produces: `tour_crew_members` (`id`, `tour_id`, `driver_id`, `role` string(16) `driver|helper`, `team_id` null ; unique `(tour_id, driver_id)`).
- Produces: `AddTourCrewMember::execute(Tour $tour, string $driverId, AuditContext $context): TourCrewMember` (rôle = `kind` de la personne) ;
  `AssignTeamToTour::execute(Tour $tour, string $teamId, AuditContext $context): Tour`.
- Routes : `POST tours/{tour}/crew` `{driverId}` ; `DELETE tours/{tour}/crew/{driver}` ; `POST tours/{tour}/assign-team` `{teamId}` ; permission `tours.update`.
- Consumes: `TourScopeGuard::driver()` (tâche 1) pour l'organisation et le fournisseur de la tournée.

Règles (422 sur `driverId`) :
- la personne est déjà le chauffeur principal de la tournée → « Cette personne est déjà le chauffeur de la tournée. » ;
- elle est chauffeur ou équipière d'une autre tournée non annulée du même `tour_date` → « {nom} est déjà sur la tournée {numéro} ce jour-là. » ;
- tournée `completed` ou `cancelled` → « Cette tournée est clôturée : son équipage ne change plus. ».

`AssignTeamToTour` : le responsable devient `tours.driver_id` **si** la tournée n'a pas de chauffeur, sinon il rejoint l'équipage ; les autres membres rejoignent l'équipage
(`team_id` renseigné) ; tout ou rien en transaction ; une seule règle violée annule l'ensemble avec le message de la personne en cause. Audit `tour.crew_changed`.

- [ ] **Step 1: Write the failing tests** : une ligne par règle + `assigns a team: lead becomes driver, helpers join the crew` +
  `keeps the tour crew when the team changes afterwards` (copie, pas lien vivant).
- [ ] **Step 2: Run** `vendor\bin\pest tests/Feature/Api/V1/Tours/TourCrewTest.php` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** + `vendor\bin\pest tests/Feature/Api/V1/Tours` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tours): équipage d'une tournée`

### Task 4: Écrans web

**Files:**
- Modify: `frontend/src/modules/drivers/` (formulaire : `kind`, fournisseur facultatif ; colonne « Rôle » dans la liste)
- Create: `frontend/src/modules/teams/` (`api/teams.api.ts`, `hooks/useTeams.ts`, `types/team.ts`, `components/TeamForm.tsx` avec sélection des membres et du responsable,
  `pages/Team{List,Create,Edit}Page.tsx`)
- Create: `frontend/src/modules/tours/components/TourCrewPanel.tsx` (chauffeur, équipiers, bouton « Affecter une équipe »)
- Modify: routeur, menu (« Équipes », permission `teams.view`), `TourDetailPage.tsx`
- Test: `frontend/src/modules/teams/components/TeamForm.test.tsx`, `frontend/src/modules/tours/components/TourCrewPanel.test.tsx`

- [ ] **Step 1: Write the failing tests** — le formulaire n'offre comme responsable que des chauffeurs ; le panneau affiche le message serveur
  « … est déjà sur la tournée … ce jour-là. ».
- [ ] **Step 2: Run** `npx vitest run src/modules/teams src/modules/tours/components/TourCrewPanel.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** + `npx vitest run src/modules/drivers src/modules/tours` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): aides-chauffeurs, équipes et équipage`

## Hors périmètre R2
L'appli mobile reste réservée au chauffeur principal : un équipier n'a pas de compte mobile. Les temps déclarés (`driver_activities`) ne changent pas.

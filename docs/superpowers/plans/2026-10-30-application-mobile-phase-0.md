# Application mobile — Phase 0 : réceptions (backend + back-office) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** rendre les réceptions de colis opérationnelles dans Laravel et le back-office avant le mobile : créées par l'import, constatées colis par colis, clôturées.

**Architecture:** module `app/Modules/Receptions` (modèles, Actions, Query, ScopeGuard) ; tables nouvelles `receptions`, `reception_packages`, `depot_users` ; statuts en lignes de `statuses` ; import étendu par `receptionNumber` ; API `api/v1/receptions` ; module React `frontend/src/modules/receptions`.

**Tech Stack:** Laravel 13, Pest, MySQL ; React 19, TanStack Query, Vitest + MSW.

**Spec:** `docs/superpowers/specs/2026-10-30-application-mobile-design.md` (§1, §2), `…-phases.md` (Phase 0).

## Global Constraints

- Aucune table existante modifiée ; seules `receptions`, `reception_packages`, `depot_users` sont créées.
- Le constat ne crée jamais `Reception`, `ReceptionPackage`, `Order` ni `Package` ; un colis inconnu ou étranger est refusé (422), jamais rattaché.
- Présence (`expected|received|missing`) et état (`unknown|intact|damaged`) sont deux colonnes distinctes.
- Statuts lus dans `statuses` (sources `reception`, `reception_package`) ; aucun code en dur hors seeder.
- Unicité (`organization_id`, `customer_id`, `external_number`) ; libellé `<CODE CLIENT EN MAJUSCULES>-<numéro>` calculé.
- Une réception clôturée n'est pas une entrée en stock (aucun `StockMovement`).
- Écritures par Actions avec verrou, audit (`WriteAuditLog`) et `version` incrémentée ; `entityVersion` différent → 409 `conflict`.
- Fichiers ≤ 200 lignes, textes en français.

## Review Focus

- Deux agents constatent le même colis : le second, avec une version périmée, reçoit 409 avec l'état serveur, rien n'est écrasé (Task 4).
- Même `external_number` chez deux clients : deux réceptions distinctes, aucun croisement de colis (Task 3).
- Ré-import d'une commande dont la réception a déjà des constats : mise à jour refusée, constats intacts (Task 3).
- Scan d'un code-barres d'un colis d'un autre client ou d'une autre réception : 422 `packageBarcode`, aucun lien créé (Task 4).
- Clôture d'une réception avec des colis encore `expected` : refusée sauf clôture partielle explicite (Task 5).

---

### Task 1: Tables, modèles, statuts

**Files:**
- Create: `database/migrations/2026_10_30_100000_create_receptions_table.php`, `…100001_create_reception_packages_table.php`, `…100002_create_depot_users_table.php`
- Create: `app/Modules/Receptions/Models/{Reception,ReceptionPackage,DepotUser}.php`, `app/Modules/Receptions/Enums/{ReceptionPresence,ReceptionCondition}.php`
- Modify: `app/Shared/Database/MorphMap.php` (alias `reception`, `reception_package`, `depot_user`), `database/seeders/StatusSeeder.php`, `database/seeders/StatusTransitionSeeder.php`
- Test: `tests/Feature/Receptions/ReceptionSchemaTest.php`

**Interfaces — Produces:** `Reception` (`displayNumber(): string`, relations `customer`, `depot`, `packages(): HasMany<ReceptionPackage>`), `ReceptionPackage` (`package()`, casts enums, `version` int), `DepotUser`. Statuts `reception` : `expected`, `in_progress`, `partial`, `closed` (transitions expected→in_progress→partial|closed, partial→in_progress (réouverture), closed→in_progress (réouverture)). `reception_package` : `pending`, `checked`.

- [ ] Step 1: tests — unicité composée (même numéro, deux clients → deux lignes ; même client → `UniqueConstraintViolationException`), `displayNumber()` = `IKEA-45879`, suppression d'un colis supprime son lien (cascade), statuts semés et rejouables (compte stable au rejeu).
- [ ] Step 2: `php artisan test tests/Feature/Receptions/ReceptionSchemaTest.php` → FAIL.
- [ ] Step 3: migrations (ULID, FK `organization_id`, `customer_id`, `depot_id` restrict ; `package_id` cascadeOnDelete ; index `(reception_id, presence)` ; `depot_users` unique `(organization_user_id, depot_id)`), modèles, enums, alias, lignes de statuts.
- [ ] Step 4: test → PASS ; `php artisan test tests/Feature/Statuses` → PASS.
- [ ] Step 5: commit `feat(receptions): tables, modèles et statuts`.

### Task 2: Rôle agent de dépôt, permissions, rattachement aux dépôts

**Files:**
- Modify: `database/seeders/PermissionSeeder.php`, `PermissionMenuMap.php`, `RoleSeeder.php`
- Create: `app/Modules/Receptions/Actions/{AssignDepotUser,RemoveDepotUser}.php`, `app/Modules/Receptions/Services/DepotAccess.php`, `app/Http/Controllers/Api/V1/Depots/DepotUserController.php`, requêtes et ressource, `app/Policies/ReceptionPolicy.php`
- Test: `tests/Feature/Receptions/DepotUsersTest.php`

**Interfaces — Produces:** permissions `receptions.view`, `receptions.check`, `receptions.close`, `depot_users.manage` ; rôle `DEPOT_AGENT` (`receptions.view`, `receptions.check`) ; `DepotAccess::depotIdsFor(User $user, string $organizationId): list<string>` (admin : tous les dépôts ; sinon rattachements). Routes `GET|POST depots/{depot}/users`, `DELETE depots/{depot}/users/{depotUser}`.

- [ ] Step 1: tests — un membre est rattaché à deux dépôts ; doublon → 422 ; membre d'une autre organisation → 422 ; sans `depot_users.manage` → 403 ; `depotIdsFor` d'un agent = ses dépôts, d'un admin = tous.
- [ ] Step 2: run → FAIL. Step 3: implémenter (Actions auditées). Step 4: run → PASS.
- [ ] Step 5: commit `feat(receptions): agents de dépôt et rattachement`.

### Task 3: Réception créée par l'import

**Files:**
- Modify: `app/Modules/Integrations/Services/Mapping/ImportTargetFields.php` (`['receptionNumber', 'optional', 'max 64']`), `app/Modules/Integrations/Actions/ImportedOrderWriter.php`
- Create: `app/Modules/Receptions/Actions/LinkOrderToReception.php`
- Test: `tests/Feature/Receptions/ImportReceptionTest.php`

**Interfaces — Produces:** `LinkOrderToReception::execute(Order $order, ?string $receptionNumber): ?Reception` — sans numéro ou sans `depot_id` sur la commande : `null`, rien créé ; sinon `firstOrCreate` réception (organisation, client, numéro ; dépôt de la commande ; statut `expected`) puis `firstOrCreate` d'un lien par colis de la commande (présence `expected`, état `unknown`, statut `pending`). Appelée dans la transaction de `create` et `update` ; `update` est refusé (422 `externalReference`) si un colis de la réception a déjà un constat.

- [ ] Step 1: tests — import avec numéro crée 1 réception + N liens ; 2 commandes même numéro → 1 réception, 2N liens ; même numéro chez un autre client → autre réception ; sans numéro → 0 réception ; ré-import identique → aucun doublon ; ré-import après un constat → refusé, constat intact ; `receptionNumber` de 65 caractères → refusé ; aucun `StockMovement` créé.
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: run → PASS, puis `php artisan test tests/Feature/Integrations` → PASS.
- [ ] Step 5: commit `feat(receptions): création par l'import des commandes`.

### Task 4: Constat d'un colis

**Files:**
- Create: `app/Modules/Receptions/Actions/CheckReceptionPackage.php`, `app/Modules/Receptions/DTOs/CheckReceptionPackageData.php`, `app/Modules/Receptions/Services/ReceptionScope.php`
- Test: `tests/Feature/Receptions/CheckReceptionPackageTest.php`

**Interfaces — Produces:** `ReceptionScope::reception(string $id, User $user, string $organizationId, bool $lock = false): Reception` (404 hors dépôts de l'utilisateur) ; `CheckReceptionPackage::execute(Reception $reception, CheckReceptionPackageData $data, AuditContext $ctx): ReceptionPackage` avec `CheckReceptionPackageData{packageBarcode|receptionPackageId, presence, condition, comment?, expectedVersion?}`. Verrou réception puis lien ; réception `closed` → 422 `status` ; colis absent de la réception → 422 `packageBarcode` ; `expectedVersion` ≠ `version` → `ReceptionConflict` (409, corps = lien serveur) ; même constat rejoué → aucun écrit ; sinon met `checked_by/at`, statut `checked`, `version+1`, audit `reception_package.checked`, passe la réception `expected → in_progress`. `damaged` exige `presence = received` et un commentaire.

- [ ] Step 1: tests — reçu/manquant/endommagé ; endommagé sans commentaire → 422 ; colis d'un autre client → 422 ; réception d'un autre dépôt → 404 ; version périmée → 409 sans écriture ; rejeu identique → 1 seul audit ; aucune création de `Package`/`Order`/lien (comptes inchangés).
- [ ] Step 2: run → FAIL. Step 3: implémenter. Step 4: run → PASS.
- [ ] Step 5: commit `feat(receptions): constat colis par colis`.

### Task 5: Clôture, réouverture, photos

**Files:**
- Create: `app/Modules/Receptions/Actions/{CloseReception,ReopenReception}.php`
- Test: `tests/Feature/Receptions/CloseReceptionTest.php`

**Interfaces — Produces:** `CloseReception::execute(Reception, bool $partial, AuditContext): Reception` — colis encore `expected` : refusé sauf `$partial` (statut `partial`), sinon `closed` ; `closed_by/at`. `ReopenReception::execute(Reception, string $reason, AuditContext)` → `in_progress`, motif audité, permission `receptions.close`. Photos : `AttachEntityDocument` sur le lien (`document_type` `reception_photo`), fichier image validé comme les preuves du portail fournisseur.

- [ ] Step 1: tests — clôture complète, partielle, refus sans `partial`, réouverture avec motif, photo PNG acceptée, SVG refusé, aucune `StockMovement`.
- [ ] Step 2–4: FAIL → implémenter → PASS. Step 5: commit `feat(receptions): clôture, réouverture et photos`.

### Task 6: API back-office

**Files:**
- Create: `app/Http/Controllers/Api/V1/Receptions/{ReceptionController,ReceptionPackageController}.php`, requêtes `ListReceptionRequest`, `CheckReceptionPackageRequest`, `CloseReceptionRequest`, ressources `ReceptionResource`, `ReceptionPackageResource`, `app/Modules/Receptions/Queries/ReceptionListQuery.php`
- Modify: `routes/api.php` (groupe organisation)
- Test: `tests/Feature/Api/V1/Receptions/ReceptionApiTest.php`

**Interfaces — Produces:** `GET receptions?depotId&status&customerId&search&page&perPage` (search sur numéro externe et libellé préfixé) ; `GET receptions/{id}` (compteurs `expected`, `received`, `missing`, `damaged`, progression) ; `GET receptions/{id}/packages?presence` ; `POST receptions/{id}/packages/check` ; `POST receptions/{id}/packages/{receptionPackage}/photos` ; `POST receptions/{id}/close` ; `POST receptions/{id}/reopen`. Ressource : `id, externalNumber, displayNumber, status, statusLabel, customer{id,code,name}, depot{id,name}, expectedAt, closedAt, counts, version`.

- [ ] Step 1: tests — liste filtrée aux dépôts de l'agent, recherche `IKEA-45879` et `45879`, 403 sans permission, 404 autre organisation, compteurs exacts, 409 sur conflit.
- [ ] Step 2–4: FAIL → implémenter → PASS ; `php artisan route:list --path=api/v1/receptions`.
- [ ] Step 5: commit `feat(receptions): API back-office`.

### Task 7: Back-office React

**Files:**
- Create: `frontend/src/modules/receptions/{api/receptions.api.ts,types/reception.ts,hooks/useReceptions.ts,pages/ReceptionListPage.tsx,pages/ReceptionDetailPage.tsx,components/ReceptionPackagesTable.tsx,components/CheckPackageDialog.tsx,components/CloseReceptionDialog.tsx,components/ScanInput.tsx}`, `frontend/src/modules/depots/components/DepotUsersPanel.tsx`
- Modify: routeur, `app/Shared/Menu/MenuCatalogue.php` (entrée `receptions`, permission `receptions.view`), `DepotDetailPage.tsx`, traductions `fr.json`
- Test: `frontend/src/modules/receptions/pages/Receptions.test.tsx`, `DepotUsersPanel.test.tsx`

- [ ] Step 1: tests Vitest — liste et recherche ; détail avec progression ; scan (saisie + Entrée) qui appelle `check` ; 409 affiche « Un autre agent a déjà constaté ce colis » et recharge ; clôture partielle demandée quand il reste des colis attendus ; aucun bouton de création ; panneau des agents d'un dépôt.
- [ ] Step 2–4: FAIL → implémenter → PASS ; `npm run lint && npm run typecheck && npm run test`.
- [ ] Step 5: commit `feat(receptions): écrans du back-office`.

### Task 8: Documentation, matrice legacy, vérification de phase

**Files:**
- Create: `docs/mobile/receptions-legacy-mapping.md` (champ `script.sql` → V2 → écart : `ReceptionNumber`→`external_number`, `CodeClient`→`customer_id`, `Etat`→`status`, `AgenceID`→`depot_id`, `Scanne`→`presence`+`status`, `CodeStoc`/`TempEmeplacement`→ phase 3, `PNumInconnu`→ colis inconnu = refus, `ReceptionItemsSUP`/`OT_Receptions` non repris), `docs/mobile/README.md`
- Modify: `C:\Users\badz_\Desktop\PFE\Conception\Diagramme\Classe\classes-interne.puml` (classes `Reception`, `ReceptionPackage`, `DepotUser` et relations)

- [ ] Step 1: suite Pest complète détachée, Vitest back-office, pint, Playwright des portails après re-semis.
- [ ] Step 2: commit `feat(mobile): phase 0 — réceptions backend et back-office`.

# Application mobile — Phase 1 : fondations, authentification, moteur offline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une application Expo installable qui se connecte, télécharge son périmètre, écrit hors ligne dans une outbox durable et synchronise sans perte ni doublon, sur un protocole serveur idempotent.

**Architecture:** backend `app/Modules/Mobile` (appareils, jeton à capacités `mobile` + `device:<id>` + `org:<id>`, middleware `mobile.context`, protocole `sync/*` avec registre de gestionnaires d'opérations) ; application `mobile/` (Expo SDK 58, Expo Router, `expo-sqlite`, `expo-secure-store`) dont le moteur offline (`src/offline`) est indépendant de React Native et testé sous Node contre une vraie SQLite.

**Tech Stack:** Laravel 13, Pest ; Expo SDK 58, React Native 0.88, TypeScript, Jest (`jest-expo`), React Native Testing Library, `better-sqlite3` (tests seulement), Maestro (E2E, si installable).

**Spec:** `docs/superpowers/specs/2026-10-30-application-mobile-design.md` (§3, §4, §5).

## Global Constraints

- Protocole version `1` ; lots ≤ 200 opérations ; médias ≤ 10 Mo ; `operationId` UUID v4 unique serveur.
- Rejouer un `operationId` renvoie la réponse enregistrée sans réécrire ; une dépendance non acceptée → `dependency_failed`.
- Aucun identifiant envoyé par l'app ne prouve une autorisation : chaque opération revérifie périmètre et statut au moment de son application.
- Jeton mobile refusé par l'interne (`internal.token`) et par les portails ; jetons interne et portails refusés par `/api/v1/mobile`.
- L'app n'utilise jamais AsyncStorage pour une donnée métier ; jeton et identifiant d'appareil dans `expo-secure-store`.
- Une opération locale est « en attente » jusqu'à son accusé ; purge seulement après `accepted`/`rejected` enregistré.
- Déconnexion ou expiration : outbox et médias conservés, repris par le **même** utilisateur.
- Statuts et règles servis par l'API et mis en cache ; aucun code de statut en dur dans l'app.
- Fichiers ≤ 200 lignes ; textes en français.

## Review Focus

- Arrêt brutal entre l'écriture locale et l'envoi : au redémarrage l'opération repart, une seule fois côté serveur (Task 7).
- Réponse serveur perdue après acceptation : le renvoi du même `operationId` rend la réponse enregistrée (Task 3).
- Jeton expiré pendant que l'outbox contient des opérations : rien n'est perdu, l'envoi reprend après reconnexion (Task 7).
- Appareil révoqué au back-office : la requête suivante répond 403 `mobile_access_revoked`, l'app garde l'outbox et l'annonce (Tasks 2, 8).
- Changement de périmètre (dépôt retiré) : les entités sorties arrivent en tombstones et disparaissent du cache (Task 4).

---

### Task 1: Tables et modèles mobiles

**Files:** migrations `2026_10_31_100000_create_mobile_devices_table.php`, `…100001_create_mobile_operations_table.php` ; `app/Modules/Mobile/Models/{MobileDevice,MobileOperation}.php` ; `tests/Feature/Mobile/MobileSchemaTest.php`.

**Produces:** `mobile_devices` (`user_id`, `organization_id`, `device_uid` unique par utilisateur, `name`, `platform`, `app_version`, `last_seen_at`, `revoked_at`) ; `mobile_operations` (`operation_id` unique, `device_id`, `user_id`, `organization_id`, `type`, `target_type`, `target_id`, `occurred_at_device`, `received_at`, `result`, `response` JSON, `entity_version`).

- [ ] Tests (unicité `operation_id`, `device_uid` par utilisateur) → FAIL → migrations + modèles → PASS.

### Task 2: Connexion mobile, appareil, contexte

**Files:** `app/Modules/Mobile/Support/MobileToken.php`, `Actions/LoginMobileUser.php`, `Services/CurrentMobileContext.php`, `app/Http/Middleware/EnsureMobileContext.php`, `app/Http/Controllers/Api/V1/Mobile/MobileAuthController.php`, `routes/mobile.php`, `bootstrap/app.php`, `RejectCustomerPortalToken.php` (refuse aussi `MobileToken`), permissions `mobile.depot.access` (rôle `DEPOT_AGENT`) et `mobile.driver.access` (rôle `driver`) ; `tests/Feature/Mobile/MobileAuthTest.php`.

**Produces:** `POST api/v1/mobile/auth/login {email, password, organizationId?, deviceUid, deviceName, platform, appVersion}` → `{token, user, organization, spaces: ['depot'|'driver'], depots: [{id,name}], driver: {id,name}|null, permissions}` (409 `organization_selection_required` si plusieurs organisations) ; `GET auth/me` ; `POST auth/logout` ; `CurrentMobileContext::{user(), organizationId(), device(), depotIds(), driver(), can()}` ; refus 403 `{code: 'mobile_access_revoked'}`. Limiteurs `mobile-login` (5 essais/min par IP + e-mail), `mobile` (300/min), `mobile-sync` (60/min).

- [ ] Tests : agent → espace `depot` et ses dépôts ; chauffeur → `driver` ; compte sans permission mobile → 403 neutre ; appareil révoqué, compte désactivé, appartenance inactive → 403 `mobile_access_revoked` à la requête suivante ; jeton mobile refusé par `/api/v1/orders` ; jeton interne refusé par `/api/v1/mobile/auth/me` ; 6ᵉ essai → 429 → FAIL → implémenter → PASS.

### Task 3: Envoi d'opérations idempotent

**Files:** `app/Modules/Mobile/Sync/{OperationHandler.php (interface), OperationRegistry.php, ApplyOperations.php, OperationResult.php}`, `Sync/Handlers/DeviceHeartbeat.php`, `app/Http/Requests/Api/V1/Mobile/PushOperationsRequest.php`, contrôleur `SyncController::operations` ; `tests/Feature/Mobile/PushOperationsTest.php`.

**Produces:** `interface OperationHandler { type(): string; apply(array $op, CurrentMobileContext $ctx): OperationResult }` ; `OperationResult::{accepted(array $data, ?int $version), rejected(string $code, string $message), conflict(array $current)}` ; `POST sync/operations {protocol: 1, operations: [...]}` → `{results: [{operationId, result, code?, data?, current?}]}`. Traitement dans l'ordre, une transaction par opération, enregistrement dans `mobile_operations` dans la même transaction. Type inconnu → `rejected unknown_type` ; dépendance non acceptée → `rejected dependency_failed`. Phase 1 n'enregistre que `device.heartbeat`.

- [ ] Tests : lot de 3 → 3 `accepted` ; même lot rejoué → mêmes réponses, aucune nouvelle ligne ; dépendance rejetée ; type inconnu ; 201 opérations → 422 ; `operationId` non UUID → 422 ; opération d'un autre utilisateur au même `operationId` → `rejected operation_id_taken` → FAIL → implémenter → PASS.

### Task 4: Bootstrap et changements

**Files:** `app/Modules/Mobile/Sync/{ScopeResolver.php, ChangeFeed.php, Referentials.php}`, `SyncController::{bootstrap,changes}` ; `tests/Feature/Mobile/BootstrapTest.php`.

**Produces:** `GET sync/bootstrap?scope=depot:<id>|driver` → `{protocol, schemaVersion, serverTime, referentials: {statuses: [...], transitions: [...], settings: {breaks: {afterMinutes, durationMinutes}}}, entities: {receptions: [...], receptionPackages: [...]}, cursor}` (pages de 500, `cursor` opaque) ; `GET sync/changes?scope&since` → `{upserts, tombstones: [{type, id}], cursor}`. Un `scope` hors périmètre → 403. Les entités chauffeur arrivent en phase 5 (le contrat est fixé ici, la liste vide).

- [ ] Tests : agent → réceptions de son dépôt seulement ; autre dépôt → 403 ; changement après curseur → upsert ; réception passée à un dépôt non servi → tombstone ; règle de pause par défaut 240/45 → FAIL → implémenter → PASS.

### Task 5: Médias

**Files:** `app/Modules/Mobile/Actions/StoreMobileMedia.php`, `SyncController::media` ; `tests/Feature/Mobile/MediaTest.php`.

**Produces:** `POST sync/media` multipart `{file, sha256, operationId}` → `{documentId}` ; image ou PDF, ≤ 10 Mo ; empreinte recalculée et comparée (différente → 422) ; même empreinte dans l'organisation → même document (idempotent) ; `Document` `mobile_upload`, `reference_number` = empreinte, rattaché plus tard par l'opération qui le cite.

- [ ] Tests : envoi, renvoi identique (même id), empreinte fausse, SVG refusé → FAIL → implémenter → PASS ; commit backend.

### Task 6: Application Expo, design system, i18n

**Files:** `mobile/` (créé par `npx create-expo-app@latest mobile --template default@sdk-58`, puis nettoyé), `mobile/app/{_layout.tsx,(auth)/login.tsx,(depot)/index.tsx,(driver)/index.tsx}`, `mobile/src/ui/*`, `mobile/src/i18n/fr.ts`, `mobile/jest.config.js`, `mobile/package.json` (scripts `lint`, `typecheck`, `test`).

- [ ] `npx expo install expo-sqlite expo-secure-store expo-file-system expo-crypto expo-camera @react-native-community/netinfo` ; `npm i -D better-sqlite3 @testing-library/react-native` ; test de rendu de l'écran de connexion → FAIL → écrans → PASS ; `npm run typecheck && npm run lint && npm test`.

### Task 7: Base locale, outbox, moteur de synchronisation

**Files:** `mobile/src/offline/{db.ts (interface Db), sqliteDb.ts (expo-sqlite), migrations.ts, outbox.ts, syncEngine.ts, transport.ts, backoff.ts, cache.ts}`, `mobile/src/offline/testing/nodeDb.ts` (better-sqlite3) ; tests `mobile/src/offline/__tests__/*.test.ts`.

**Produces:** `interface Db { exec(sql), run(sql, params), all<T>(sql, params), transaction(fn) }` ; `Outbox.enqueue({type, target, payload, dependsOn})` (UUID, `occurredAtDevice`, `status: 'pending'`) ; `SyncEngine.run(): Promise<SyncReport>` (push par lots ordonnés, enregistre chaque résultat, puis pull `changes`) ; statuts `pending|sending|accepted|rejected|conflict` ; backoff 2ⁿ s plafonné à 5 min ; 401/403 → arrêt sans perte.

- [ ] Tests (faux serveur en mémoire respectant le contrat) : 1000 opérations envoyées en 5 lots sans doublon ; coupure pendant un lot (réponse perdue) → renvoi, une seule application ; « arrêt brutal » (nouvelle instance sur la même base) → reprise ; 401 → outbox intacte ; conflit → statut `conflict`, rien d'écrasé ; tombstone → entité supprimée du cache ; migrations rejouables → FAIL → implémenter → PASS.

### Task 8: Session, écrans de synchronisation, E2E

**Files:** `mobile/src/auth/{session.ts, useSession.ts}`, `mobile/app/(auth)/organization.tsx`, `mobile/app/sync.tsx` (état, journal, conflits, bouton synchroniser) ; `mobile/e2e/login-and-sync.yaml` (Maestro).

- [ ] Tests RNTL : connexion → espace selon `spaces` ; 403 `mobile_access_revoked` → retour connexion avec « opérations en attente conservées » ; écran sync affiche compteurs `pending/conflict` → FAIL → implémenter → PASS.
- [ ] E2E : build de développement Android (`npx expo run:android`) sur `Medium_Phone_API_35`, Maestro `login-and-sync.yaml` ; si Maestro ou le build échoue sur la machine, consigner `Ruling:` et reporter à la phase 10.
- [ ] Suite Pest complète, Vitest back-office, `mobile` lint/typecheck/test, commit `feat(mobile): phase 1 — fondations, authentification et moteur offline`.

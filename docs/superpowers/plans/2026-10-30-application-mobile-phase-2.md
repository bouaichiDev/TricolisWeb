# Application mobile — Phase 2 : Dépôt, réceptions

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** un agent de dépôt travaille ses réceptions depuis l'application, hors ligne compris : liste, recherche,
détail avec progression, scan (douchette ou caméra), constat présence/état/commentaire/photo, conflit entre agents
visible et résolu sans écrasement, clôture (complète ou partielle explicite) pour qui en a le droit.

**Architecture:** côté serveur, trois gestionnaires d'opérations qui passent par les Actions de la phase 0 et
revérifient tout à l'application (périmètre dépôt, permission, statut, version). Côté application : les médias
partent avant les opérations qui les citent ; l'écran affiche l'état serveur du cache, recouvert des opérations en
attente ou en conflit — rien n'est « confirmé » localement.

**Tech Stack:** Laravel 13 / Pest ; Expo SDK 58, expo-sqlite, expo-camera (`CameraView`, lecture de codes), Jest
(projets `logic` et `app`), RNTL 14.

**Hors périmètre :** création de colis ou de réception depuis le mobile ; réouverture (back-office) ; entrée en stock.

---

### Task 1: Lignes de réception partagées et constat par opération

**Files:** `app/Modules/Mobile/Sync/ReceptionRows.php` (sérialisation extraite de `DepotFeed`),
`app/Modules/Mobile/Sync/Handlers/CheckReceptionPackageHandler.php`, `app/Modules/Mobile/Services/MobileAuditContext.php`,
`config/mobile.php` (enregistrement) ; tests `tests/Feature/Mobile/Receptions/CheckOperationTest.php`.

**Produces:** type `reception.package.check`, payload `{receptionId, receptionPackageId?|packageBarcode?, presence,
condition, comment?}`, `entityVersion` → `expectedVersion`. Réponse acceptée : la ligne de colis (même forme que le
téléchargement) et sa version ; conflit : la ligne serveur dans `current`.

- [ ] Tests : constat accepté puis rejoué (une écriture, même réponse) ; version périmée → `conflict` avec l'état
  serveur ; réception d'un dépôt hors périmètre → `not_found` sans fuite ; réception clôturée → `invalid` ; sans
  `receptions.check` → `forbidden` ; code inconnu → `invalid` ; `abîmé` sans commentaire → `invalid` → FAIL →
  implémenter → PASS.

### Task 2: Clôture et photo par opération

**Files:** `Handlers/CloseReceptionHandler.php` (`reception.close`, `{receptionId, partial}`, `receptions.close`,
version de la réception), `Handlers/ReceptionPhotoHandler.php` (`reception.package.photo`,
`{receptionId, receptionPackageId, mediaSha256}`), `app/Modules/Receptions/Actions/LinkReceptionPhoto.php` (rattache un
document `mobile_upload` du même auteur au colis, type `reception_photo`, audit) ; tests
`tests/Feature/Mobile/Receptions/{CloseOperationTest,PhotoOperationTest}.php`.

- [ ] Tests : clôture complète refusée s'il reste des colis attendus, partielle acceptée si demandée ; version de
  réception périmée → `conflict` ; agent sans `receptions.close` → `forbidden` ; photo : média inconnu ou d'un autre
  compte → `invalid` ; rejeu → un seul rattachement ; photo dépendant d'un constat rejeté → `dependency_failed` →
  FAIL → PASS.

### Task 3: Médias avant opérations (application)

**Files:** `mobile/src/offline/media.ts` (`MediaStore` : `add(uri, sha256, operationId)`, `pending()`,
`markUploaded`), `transport.ts` (`uploadMedia`), `httpTransport.ts` (multipart `sync/media`), `syncEngine.ts` (envoie
les médias en attente avant les opérations), `testing/fakeServer.ts` ; tests `__tests__/media.test.ts`.

- [ ] Tests : média envoyé avant l'opération qui le cite ; échec d'envoi → opérations non envoyées, rien perdu ;
  renvoi d'un média déjà reçu → même document ; fichier disparu → opération marquée `rejected` localement avec motif
  → FAIL → PASS.

### Task 4: Données des réceptions sur l'appareil

**Files:** `mobile/src/depot/receptions/{repository.ts, overlay.ts, commands.ts, types.ts}` ; tests
`mobile/src/depot/__tests__/*.test.ts` (projet `logic`, ajouter `depot` à `testMatch`).

**Produces:** `listReceptions(depotId, search)` (numéro, client, progression) ; `receptionDetail(id)` ;
`findByBarcode(receptionId, code)` ; recouvrement : chaque colis porte `local: 'pending' | 'conflict' | null` et la
valeur proposée ; `checkPackage(...)` écrit l'opération (version vue, dépendance sur l'opération en attente du même
colis) ; `closeReception(...)` ; `keepServerValue(operationId)` (conflit tranché : statut `resolved`).

- [ ] Tests : progression recalculée avec les constats en attente ; deux constats successifs du même colis → le
  second dépend du premier ; conflit → le colis montre la valeur serveur et la proposition refusée ; garder la valeur
  serveur → plus de conflit ; recherche `IKEA-45879` ; code hors réception → « pas dans cette réception » → FAIL → PASS.

### Task 5: Écrans dépôt

**Files:** `mobile/src/app/depot/receptions/{index.tsx, [id].tsx}`, `mobile/src/screens/depot/*`
(liste, détail, `ScanField` — douchette en saisie clavier, focus conservé —, `CameraScanner`, `CheckPackageSheet`,
`CloseReceptionSheet`, `ConflictCard`), `src/i18n/fr.ts` ; libellés de statut tirés des référentiels en cache.

- [ ] Tests RNTL : scan d'un code attendu → fiche de constat ; « abîmé » exige un commentaire ; constat hors ligne →
  « en attente » ; conflit → carte avec les deux valeurs ; clôture : partielle demandée explicitement ; agent sans
  droit de clôture → bouton absent → FAIL → PASS.

### Task 6: Vérification et commit

- [ ] Maestro `mobile/e2e/depot-reception.yaml` écrit (exécution en phase 10, comme la phase 1).
- [ ] Correctifs de la relecture de la phase 1.
- [ ] Pint, suite Pest complète (détachée), Vitest, `mobile` lint/typecheck/test, Playwright portails après
  re-semis, registre, commit `feat(mobile): phase 2 — réceptions au dépôt`.

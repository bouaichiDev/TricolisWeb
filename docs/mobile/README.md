# Application mobile Tricolis — documentation

Conception : `docs/superpowers/specs/2026-10-30-application-mobile-design.md` et `…-phases.md`.

## Phase 0 — réceptions (backend + back-office)

- **Modèle** : `receptions`, `reception_packages`, `depot_users` (tables nouvelles, aucune table existante modifiée) ;
  référentiels `reception` et `reception_package` (`ReceptionStatusSeeder`, rejouable).
- **Création** : uniquement par l'import des commandes, quand la correspondance alimente `receptionNumber` et que la
  commande a un dépôt. Sans numéro ou sans dépôt, aucune réception n'est créée (sans avertissement : le résumé d'import
  n'a pas de canal pour cela). Plusieurs commandes du même client partagent une réception par numéro.
- **Ré-import** : refusé dès qu'un colis de la commande a été constaté (les colis seraient remplacés).
- **Constat** (`receptions.check`) : présence (`received`, `missing`) et état (`intact`, `damaged` — commentaire
  obligatoire) ; un code hors réception est refusé sans dire à qui il appartient ; `expectedVersion` périmée → 409 avec
  l'état serveur ; rejeu identique sans écriture ; photo via `Document`.
- **Clôture** (`receptions.close`) : complète, ou partielle sur demande explicite ; réouverture motivée et auditée.
  **Clôturer n'est pas entrer en stock** : aucun `StockMovement`.
- **Périmètre** : un agent ne voit que les dépôts auxquels le back-office l'a rattaché (`DEPOT_AGENT` : voir et
  constater) ; propriétaire ou `depot_users.manage` : tous les dépôts. Hors périmètre : 404.
- **API** : `GET receptions`, `GET receptions/{id}`, `GET receptions/{id}/packages`, `POST …/packages/check`,
  `POST …/packages/{id}/photos`, `POST receptions/{id}/close|reopen` ; `GET|POST depots/{depot}/users`,
  `DELETE depots/{depot}/users/{id}`.
- **Back-office** : Exploitation → Réceptions (liste, recherche `IKEA-45879`, détail, scan, constat, clôture) ;
  fiche dépôt → Agents du dépôt.
- **Héritage** : `receptions-legacy-mapping.md`.

## Phase 1 — fondations, authentification, moteur hors ligne

- **API** (`/api/v1/mobile`, `routes/mobile.php`) : `auth/login|logout`, `auth/me`, `sync/bootstrap`, `sync/changes`,
  `sync/operations` (protocole 1, idempotent par `operationId`), `sync/media` (déduplication sha256).
- **Tables** : `mobile_devices` (appareil, révocable), `mobile_operations` (journal idempotent). Jeton Sanctum à
  capacités `mobile`, `device:<id>`, `org:<id>` ; à chaque requête `mobile.context` revérifie compte, appareil,
  appartenance, organisation et permission (`mobile.depot.access`, `mobile.driver.access`) — refus `403
  mobile_access_revoked`.
- **Application** (`mobile/`, Expo SDK 58) : `src/offline` (SQLite, outbox, cache, moteur, transport HTTP, délai de
  reprise 2ⁿ s plafonné à 5 min), `src/auth` (session : jeton en stockage sécurisé, profil en base locale pour démarrer
  hors ligne), `src/sync` (déclenchement : connexion, réseau retrouvé, premier plan, échec), `src/screens`, `src/ui`,
  `src/i18n/fr.ts`. Un accès fermé ou un jeton expiré ramène à la connexion sans toucher à l'outbox ; un autre compte
  ne peut pas se connecter tant que des opérations attendent.
- **Lancer** : `cd mobile && npm install && npx expo run:android` ; `EXPO_PUBLIC_API_URL` (défaut
  `http://10.0.2.2:8000`, l'hôte vu par l'émulateur). Vérifier : `npm run lint && npm run typecheck && npm test`.
- **E2E** : `mobile/e2e/login-and-sync.yaml` (Maestro), exécuté à la phase 10.

## Décisions ouvertes

- Transport entrant (chauffeur, camion, fournisseur de la réception legacy) : non modélisé.
- Réception par article (`ReceptionItemsSUP`) : non reprise.
- Avertissement d'import quand une réception ne peut pas être créée (pas de dépôt).

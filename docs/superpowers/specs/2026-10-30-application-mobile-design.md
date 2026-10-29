# Application mobile Tricolis (Dépôt, Chauffeur) — conception

Consignes : `PFE/Project/Tricolis_Mobile/Phase_00…Phase_10`. Découpage par phase :
`2026-10-30-application-mobile-phases.md`. Décisions prises avec l'utilisateur le 2026-10-29/30 ; il a demandé
d'appliquer les options recommandées.

## 1. Décisions

| Sujet | Décision |
|---|---|
| Réceptions | tables nouvelles `receptions` + `reception_packages`, créées par l'import des commandes ; le dépôt scanne et constate, ne crée jamais réception, commande ni colis |
| Dépôts | table `depot_users` (membre ↔ dépôt, back-office) ; rôle `DEPOT_AGENT`, permissions `mobile.depot.*` ; un agent peut servir plusieurs dépôts |
| Chauffeurs | tous les chauffeurs ayant un compte (internes et fournisseurs) ; périmètre `tour.driver_id` ; activation par invitation ; rôle `driver` + `mobile.driver.*` |
| Exécution | réutiliser statuts de colis, audit, `TrackingEvent`, `TourPeriod`, `ProofOfDelivery`, `Claim` ; tables nouvelles `mobile_devices`, `mobile_operations`, `service_executions` |
| Emplacement | `TricolisWeb/mobile` (Expo SDK 58, TypeScript, Expo Router), branche `feature/mobile-app`, un commit par phase |
| Livraison | aucun déploiement, aucune fusion, aucun build de store ; statut final `MOBILE_NOT_READY_FOR_PRODUCTION` tant que les essais terrain manquent |

Aucune table **existante** n'est modifiée. Les tables nouvelles ci-dessus sont approuvées ; toute autre structure
découverte en cours de route est consignée `BLOCKED_DESIGN_DECISION` et non créée.

## 2. Modèle serveur (module `app/Modules/Mobile`, `Receptions`)

- `receptions` : `organization_id`, `customer_id`, `depot_id`, `external_number`, `status`, `expected_at`,
  `closed_at`, `closed_by`, `version`, horodatages. Unique (`organization_id`, `customer_id`, `external_number`).
  Libellé affiché : `<CODE CLIENT>-<numéro>` (calculé, jamais stocké comme clé).
- `reception_packages` : `reception_id`, `package_id` (unique par réception), `presence` (`expected`, `received`,
  `missing`), `condition` (`unknown`, `intact`, `damaged`), `status` (référentiel `reception_package`), `comment`,
  `checked_by`, `checked_at`, `version`. Photos : `Document` + `DocumentLink` → `reception_package`.
  Présence et état sont **deux dimensions** : un colis endommagé peut être reçu.
- `depot_users` : `organization_user_id`, `depot_id`, unique, horodatages.
- `mobile_devices` : `user_id`, `organization_id`, `device_uid`, `name`, `platform`, `app_version`, `last_seen_at`,
  `revoked_at`. Jeton Sanctum lié à l'appareil (révocation = appareil + jetons).
- `mobile_operations` : `operation_id` (UUID, unique), `device_id`, `user_id`, `organization_id`, `type`,
  `target_type`, `target_id`, `occurred_at_device`, `received_at`, `result` (`accepted`, `rejected`, `conflict`),
  `response` (JSON), `entity_version`. Rejouer un `operation_id` renvoie la réponse enregistrée sans réécrire.
- `service_executions` : `order_service_id`, `tour_stop_id`, `started_at_device`, `started_at`, `ended_at_device`,
  `ended_at`, `quantity_done`, `quantity_not_done`, `reason`, `user_id`, `version`. La durée officielle vient des
  heures serveur ; les heures de l'appareil sont gardées pour l'audit.
- **Statuts** (lignes dans `statuses`, seeder rejouable, aucun code en dur dans l'app) : sources `reception`
  (`expected`, `in_progress`, `partial`, `closed`), `reception_package` (codes de constat), codes de colis
  manquants (`prepared`, `loaded`, `delivered`, `returned`, `return_confirmed`) ; transitions dans
  `status_transitions`.
- **Possession** : `TrackingEvent` n'a pas de colonne colis ; chaque transfert est donc audité sur le **colis**
  (`audit_logs`, entité `package`, actions `package.prepared`, `package.loaded`, `package.delivered`,
  `package.returned`, `package.return_confirmed`, avec tournée, appareil, opération, heure appareil) en même temps
  que son statut change. `TrackingEvent` reste au niveau du service (ce que voit le client).
- **Pauses** : `TourPeriod` `period_type = break` ; règle `mobile.breaks` (4 h → 45 min) en paramètre d'organisation.
- **Import** : `ImportTargetFields` gagne `receptionNumber` ; avec lui, le pipeline crée ou complète la réception
  et ses liens colis ; sans lui, rien n'est créé.

## 3. Protocole de synchronisation (`/api/v1/mobile`, version `1`)

Authentification : `POST auth/login` (e-mail, mot de passe, `deviceUid`, `deviceName`, `platform`) → jeton Sanctum à
capacités `mobile` + `device:<id>` ; `auth/me` rend profil, rôles, dépôts, chauffeur, permissions. Chaque requête
revérifie compte, appartenance, appareil non révoqué, permission (middleware `mobile.context`).

| Étape | Route | Contrat |
|---|---|---|
| Bootstrap | `GET sync/bootstrap?scope=depot:<id>|driver&cursor=` | référentiels (statuts, transitions, motifs, types de services, règles), puis entités du périmètre, paginé ; renvoie `schemaVersion`, `serverTime`, `cursor` |
| Delta | `GET sync/changes?scope=…&since=<cursor>` | créations, mises à jour, **tombstones** (sorties de périmètre comprises), curseur stable (`updated_at`, `id`) |
| Envoi | `POST sync/operations` | lot ordonné d'opérations `{operationId, type, target, payload, dependsOn[], occurredAtDevice, entityVersion}` ; traité dans l'ordre, une transaction par opération ; réponse par opération : `accepted` (+ version), `rejected` (code, définitif), `conflict` (état serveur) ; une opération dont la dépendance n'est pas acceptée est rejetée `dependency_failed` |
| Médias | `POST sync/media` (multipart, `operationId`, `sha256`) | idempotent par empreinte ; lié à l'opération qui le cite |
| Accusé | réponse de l'envoi | l'app ne purge une opération qu'après `accepted` / `rejected` reçus et enregistrés |

Règles serveur : les identifiants envoyés ne prouvent rien — chaque opération revérifie périmètre (organisation,
dépôt, chauffeur de la tournée), statut courant et transition autorisée, **au moment de son application** ;
`entityVersion` différent → `conflict` (jamais d'écrasement) ; chaque écriture passe par une Action métier et
l'audit. Limites : lots ≤ 200 opérations, médias ≤ 10 Mo, débits dédiés.

## 4. Application (`mobile/`)

- **Structure** : `app/` (Expo Router : `(auth)`, `(depot)`, `(driver)`), `src/offline/` (base, migrations,
  outbox, moteur de sync, médias), `src/api/`, `src/features/<domaine>/`, `src/ui/` (design system), `src/i18n/`.
- **Stockage** : `expo-sqlite` (migrations locales versionnées ; tables de cache + `outbox` + `sync_state` +
  `media`), `expo-secure-store` (jeton, identifiant d'appareil), fichiers privés (`expo-file-system`, répertoire
  documents de l'app). Jamais AsyncStorage pour une donnée métier.
- **Écriture locale d'abord** : l'action modifie le cache avec l'état « en attente », écrit l'opération dans
  l'outbox dans la même transaction SQLite ; l'interface distingue « en attente », « synchronisé », « conflit »,
  « rejeté ».
- **Moteur** : push puis pull ; déclenché au démarrage, au retour au premier plan, au retour réseau (NetInfo = indice,
  la vraie preuve est la réponse serveur), et à la demande ; backoff exponentiel ; écran de journal et de conflits ;
  aucune promesse de synchronisation application fermée.
- **Déconnexion / expiration** : l'outbox et les médias non envoyés sont conservés et repris à la reconnexion du
  même utilisateur ; un autre utilisateur ne les voit pas.
- **Scan** : `expo-camera` (codes-barres) et lecteur clavier (Bluetooth HID) ; anti-double-scan, retour sonore et
  vibration.

## 5. Tests et outils

- Laravel : Pest (Actions, API, protocole, idempotence, conflits, isolation), suite complète détachée.
- Mobile : Jest + React Native Testing Library ; le moteur offline est testé contre une vraie SQLite
  (adaptateur Node) : 1000 opérations, arrêt brutal simulé, rejeu, conflits, deux appareils.
- E2E : Maestro sur l'émulateur Android `Medium_Phone_API_35` (build de développement local) ; pas d'iOS
  disponible : consigné dans le rapport.
- Non-régression : suites des trois applications web à chaque phase.

# Intégration TomTom — horaire estimé (ETA) et optimisation de l'ordre des arrêts

Complète `docs/planning/tomtom-apis.md` (APIs, limites, tarifs, CGU) et `docs/planning/charge-tournee.md` (poids, volume).
Code : `app/Modules/Planning/{TomTom,Schedule,Estimates,Optimization}`.

## 1. Principes

- **Un seul système de planification.** TomTom s'ajoute aux fournisseurs existants (`RoutingService`, `RouteGeometryService`,
  `GeocodingService`) ; il ne les remplace pas. Les tournées, arrêts, séquences et périodes restent ceux de V2.
- **La clé reste au serveur.** `TOM_TOM_API_KEY` (`config/services.php` → `services.tomtom.key`), ou la clé chiffrée d'une ligne
  `organization_api_configurations`. Jamais dans une réponse, un journal (l'URL est masquée), ni les bundles React / React Native :
  le Web et le mobile ne parlent qu'à Laravel.
- **Rien n'est inventé.** Un point sans coordonnées, un segment sans route ou un fournisseur muet rendent les heures `null` et
  `complete = false` ; les durées connues restent additionnées et affichées comme des minimums. Pas de vol d'oiseau.
- **Rien n'est modifié en silence.** Une optimisation est une *proposition* ; l'ordre ne change qu'à l'acceptation, auditée.

## 2. Choix du fournisseur (`TomTomAccounts::for(organisation, code)`)

| Ligne `organization_api_configurations` (`gps_routing`, `gps_route_geometry`, `gps_geocoding`) | Résultat |
|---|---|
| active, réglage `{"provider":"tomtom","travelMode":"truck"}` | TomTom, clé de la ligne sinon clé serveur |
| active, autre fournisseur | fournisseur historique |
| inactive | aucun (l'organisation a coupé ce service) |
| absente | TomTom si une clé serveur existe, sinon fournisseur historique |

L'optimisation exige TomTom (seule source de matrice) : sans TomTom, elle est refusée avec un message, pas approximée.

## 3. Appels et maîtrise des coûts

| Besoin | API | Volume |
|---|---|---|
| Horaire d'une tournée | Calculate Route (un appel : dépôt → arrêts → dépôt, `computeBestOrder=false`, `traffic=true`, `departAt` si futur, gabarit du véhicule) | 1 appel par calcul |
| Proposition d'ordre | Matrix Routing v2 (dépôt + arrêts) | 1 matrice ; sync ≤ 100 cellules (≤ 200 dans 400 km), sinon async 50×50 |
| Géocodage / validation | Structured Geocode | 1 appel par adresse, à la demande |

- `TomTomClient` : délais (`TOMTOM_TIMEOUT_SECONDS`, `TOMTOM_CONNECT_TIMEOUT_SECONDS`), réessais avec backoff et gigue sur 429, 408,
  5xx et coupures, `Retry-After` respecté (borné), jamais sur 400/401/403/596.
- `TomTomThrottle` : débit par API partagé entre processus (Routing 5 QPS, Matrix 10, Geocoding 5).
- `TomTomUsage` : compteur d'appels et de transactions de matrice par organisation et par jour (observabilité ; la facture TomTom fait foi).
- Recalcul différé : plusieurs modifications rapprochées ne déclenchent qu'un `RecomputeRouteEstimateJob`
  (`TOMTOM_RECOMPUTE_DEBOUNCE_SECONDS`, 30 s). Une tournée sans estimé n'est jamais calculée d'office.
- En test, tout appel réel est interdit (`LogicException` sans `Http::preventStrayRequests()`) : seuls des `Http::fake` sont utilisés.

## 4. Erreurs

`TomTomFailure` typée, rendue par `RendersPlanningFailures` (`errors.code`) :

| Raison | HTTP | Message |
|---|---|---|
| `quota_exceeded` (429 persistant, 403 de quota) | 429 | Quota atteint, réessayez plus tard |
| `unavailable` (5xx, réseau, délai) | 503 | Fournisseur indisponible |
| `invalid_key` (403/401 de clé) | 502 | Fournisseur mal configuré |
| `no_route` | 422 au recalcul ; alerte et segments inconnus dans l'horaire | Aucun itinéraire |

## 5. Horaire estimé (ETA)

`TourScheduleInputs` lit les entrées ; `TourSchedule` appelle le fournisseur ; `TourScheduleCalculator` (pur) déroule :

1. départ du dépôt à `planned_start_at` (heure murale de l'organisation, fuseau `organizations.timezone`) ;
2. pour chaque arrêt actif (hors `skipped`/annulé) : segment → **arrivée** ; **attente** jusqu'à l'ouverture de la fenêtre
   (intersection des `requested_from/to` des services et de `time_window_from/to` de l'adresse) ; **pause** si le travail continu
   dépasse la règle (`config('mobile.breaks')`, 45 min après 4 h ; une attente assez longue remet le compteur à zéro) ;
   **service** (somme des `required_time_minutes`, sinon durée par défaut du service) ; **départ** ;
3. retour au dépôt : **fin estimée**.

Totaux distincts : distance, conduite, service, attente, pauses, total, retard dû au trafic. Alertes : retard sur fenêtre, fenêtres
incompatibles, point sans coordonnées, charge au-delà de la capacité (`TourLoad`), aucune route. Une tournée sur plusieurs jours
garde des dates complètes ; l'affichage donne une seule date si tout tient dans la journée.

## 6. Cache, durée de vie et CGU

- Table `tour_route_estimates` : un estimé par tournée, avec `fingerprint` (résumé des entrées : coordonnées à 5 décimales, départ
  à la minute, ordre, fenêtres, durées, véhicule), `computed_at`, `expires_at` (`TOMTOM_RESULT_TTL_HOURS`, 24 h) et `stale_at`.
- Lecture (`RouteEstimates::current`) : expiré → supprimé, jamais servi ; empreinte différente → périmé + recalcul en file.
  Mode `live=1` (carte) : calcul immédiat, sans écriture des périodes.
- Purge planifiée : `tricolis:purge-route-estimates` (`routes/console.php`).
- **Point juridique ouvert** : les CGU TomTom interdisent de stocker les « Results » au-delà d'un cache client borné. Le stockage
  24 h, limité à la tournée et purgé, est notre lecture prudente ; **il doit être validé par le juriste / le contrat TomTom** avant
  production. Si la validation échoue, réduire `TOMTOM_RESULT_TTL_HOURS` ou passer en calcul à la demande seulement.

## 7. Invalidation

`PlanningServiceProvider` écoute les modèles (tous les chemins : API, planification, mobile, imports) et marque périmés les
estimés **à jour** concernés, puis met un recalcul en file : tournée (`planned_start_at`, `planned_end_at`, `vehicle_id`,
`depot_id`, `tour_date`) ; arrêt créé, supprimé, resequencé, changé d'adresse ou passé/annulé ; affectation d'un service ;
service (`requested_from/to`, `required_time_minutes`, `service_id`) ; adresse (coordonnées, créneau) ; capacité du véhicule.
La comparaison d'empreinte à la lecture reste le filet de sécurité.

## 8. Optimisation (« Proposer une optimisation »)

1. `OptimizationProblemBuilder` : matrice TomTom + contraintes — **précédence** (le chargement d'une commande avant ses
   livraisons), **capacité** (`order_services.weight/volume` cumulés sur le trajet), **fenêtres**, **durées de service**,
   **verrous** (arrêts choisis par le planificateur, et arrêts arrivés / en cours / faits), départ et retour au dépôt,
   affectations existantes (seuls les arrêts de la tournée sont permutés, aucun service ne change de tournée).
2. `RouteOptimizer` (solveur maison) : insertion constructive (chargements d'abord, puis par fermeture de fenêtre), puis 2-opt et
   Or-opt jusqu'à stabilité ou fin de budget (`TOMTOM_OPTIMIZER_BUDGET_MS`, 3 s). Déterministe. Ne rend jamais pire que l'ordre actuel.
3. `RouteCost` : coût lexicographique — contraintes dures ≫ retard sur fenêtre ≫ temps (conduite + attente) et distance.
4. `ProposeTourOptimization` : enregistre une `tour_optimization_proposals` (ordre actuel / proposé, métriques avant/après, gains,
   empreinte, expiration `TOMTOM_PROPOSAL_TTL_MINUTES`). **La tournée n'est pas touchée.**
5. `AcceptOptimizationProposal` : refuse une proposition close/expirée (409), une tournée commencée (409), une tournée modifiée
   depuis le calcul (409 `stale_proposal`), une tournée confirmée ou réservée sans `confirm: true` (422). Sinon applique l'ordre via
   `ReorderTourStopsAction` (audit `tour_stop.reordered`), puis audite `tour.optimization_accepted`.

Limites : pas de priorité métier (aucune donnée n'en porte) ; pas de répartition entre tournées ni de choix de véhicule ;
heuristique (pas d'optimum garanti) ; Waypoint Optimization TomTom non utilisée (12 points max, retirée le 31/05/2027).

## 9. Contrats d'API

| Méthode | Route | Droit | Effet |
|---|---|---|---|
| GET | `/api/v1/tours/{tour}/route-estimate[?live=1]` | `tours.view` | estimé courant, `stale`, `queued` |
| POST | `/api/v1/tours/{tour}/route-estimate/recalculate` | `tours.update` | recalcul immédiat, périodes de conduite écrites |
| POST | `/api/v1/tours/{tour}/optimization-proposals` `{lockedStopIds?}` | `tours.update` | proposition, sans modification |
| POST | `/api/v1/tours/{tour}/optimization-proposals/{proposal}/accept` `{confirm?}` | `tours.update` | applique l'ordre |
| POST | `/api/v1/addresses/{address}/validate` | `addresses.view` | avis du géocodeur, sans modifier l'adresse |

Synchronisation mobile (`DriverTours`) : `route` par tournée (`computedAt`, `expiresAt`, `provider`, `distanceMeters`,
`drivingSeconds`, `serviceSeconds`, `waitingSeconds`, `breakSeconds`, `totalSeconds`, `endAt`, `start`, `end`, `geometry`
simplifiée, `complete`) et `estimate` par arrêt (`arrivalAt`, `serviceStartAt`, `serviceSeconds`, `departureAt`,
`legDistanceMeters`, `legSeconds`, `waitingSeconds`, `late`). Seuls les estimés non expirés et non périmés partent ; sinon `null`.
Le mobile les garde dans SQLite et affiche « Estimations calculées le … » hors ligne.

## 10. Navigation

« Naviguer vers l'arrêt » ouvre Google Maps, Waze ou Plans (iOS) avec les coordonnées. Tricolis n'embarque aucune navigation
guidée : pas de moteur cartographique hors ligne, et la licence TomTom l'exclut sans accord séparé (Navigation SDK natif).

## 11. Configuration (`.env`)

`TOM_TOM_API_KEY`, `TOMTOM_BASE_URL`, `TOMTOM_TIMEOUT_SECONDS`, `TOMTOM_CONNECT_TIMEOUT_SECONDS`, `TOMTOM_RETRIES`,
`TOMTOM_BACKOFF_MS`, `TOMTOM_MAX_BACKOFF_MS`, `TOMTOM_MAX_RETRY_AFTER_SECONDS`, `TOMTOM_RESULT_TTL_HOURS`, `TOMTOM_TRAVEL_MODE`,
`TOMTOM_DEFAULT_COUNTRY`, `TOMTOM_MIN_MATCH_CONFIDENCE`, `TOMTOM_RECOMPUTE_DEBOUNCE_SECONDS`, `TOMTOM_MATRIX_POLL_SECONDS`,
`TOMTOM_MATRIX_POLL_ATTEMPTS`, `TOMTOM_OPTIMIZER_BUDGET_MS`, `TOMTOM_PROPOSAL_TTL_MINUTES`. Valeurs par défaut : `config/services.php`.

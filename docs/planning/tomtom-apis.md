# API TomTom pour la planification des tournées Tricolis

Référence établie le 2026-11-05 à partir de la documentation officielle (docs.tomtom.com, vers lequel
developer.tomtom.com redirige en 301). Aucune API TomTom n'a été appelée et aucune clé n'a été lue.
Chaque fait porte son URL. « Non vérifié » signifie que la documentation consultée ne le dit pas.

Abréviations des sources utilisées plus bas :

| Code | URL |
|---|---|
| [CR] | https://docs.tomtom.com/routing-api/documentation/tomtom-maps/calculate-route |
| [RFAQ] | https://docs.tomtom.com/routing-api/documentation/tomtom-maps/product-information/faq |
| [MXI] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/product-information/introduction |
| [MXS] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/synchronous-matrix |
| [MXA] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/asynchronous-matrix-submission |
| [MXD] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/asynchronous-matrix-download |
| [MXB] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/discounted-transaction-billing |
| [MXF] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/product-information/faq |
| [MXR] | https://docs.tomtom.com/matrix-routing-v2-api/documentation/product-information/release-notes |
| [WO] | https://docs.tomtom.com/waypoint-optimization/documentation/waypoint-optimization-service |
| [GEO] | https://docs.tomtom.com/geocoding-api/documentation/tomtom-maps/v1/geocode |
| [SGEO] | https://docs.tomtom.com/geocoding-api/documentation/tomtom-maps/v1/structured-geocode |
| [GBP] | https://docs.tomtom.com/geocoding-api/documentation/tomtom-maps/v1/product-information/best-practices |
| [GEO2] | https://docs.tomtom.com/geocoding-api/documentation/tomtom-orbis-maps/v2/geocode |
| [RGEO] | https://docs.tomtom.com/search-api/documentation/reverse-geocoding-service/reverse-geocode |
| [TRF] | https://docs.tomtom.com/traffic-api/documentation/product-information/introduction |
| [PRIX] | https://docs.tomtom.com/pricing (page + données du calculateur et de la FAQ intégrées à la page) |
| [PFAQ] | https://docs.tomtom.com/platform/documentation/status-and-support/faqs |
| [QPS] | https://docs.tomtom.com/platform/documentation/platform-overview/qps-limits |
| [KEY] | https://docs.tomtom.com/platform/documentation/api-best-practices/api-key-management-best-practices |
| [CGU] | https://docs.tomtom.com/legal/terms-and-conditions (TomTom Portal Terms & Conditions) |
| [TILE] | https://docs.tomtom.com/map-display-api/documentation/raster/map-tile |
| [COPY] | https://docs.tomtom.com/map-display-api/documentation/tomtom-maps/v2/copyrights/copyrights |
| [SDKJS] | https://docs.tomtom.com/maps-sdk-js/ |
| [SDKKEY] | https://docs.tomtom.com/maps-sdk-js/guides/security/where-your-api-key-runs |
| [SDKERR] | https://docs.tomtom.com/maps-sdk-js/api-reference/types/core.SDKErrorCode.html |

Remarque générale : presque toutes les pages « TomTom Maps » portent la mention « A newer version of
this API is available… For new integration, we recommend using the latest Orbis version » ([GEO],
[TILE], [COPY]). La Routing API Orbis est en « public preview » ([routing Orbis v2](https://docs.tomtom.com/routing-api/documentation/tomtom-orbis-maps/v2/routing-service)).
Ce document décrit les versions **TomTom Maps** (GA), les seules dont les limites sont documentées.

---

## 1. Routing API — Calculate Route

**Point d'accès** [CR] :
`GET|POST https://api.tomtom.com/routing/1/calculateRoute/{lat,lon:lat,lon:...}/json?key=…`
POST porte un corps JSON (`supportingPoints`, `avoidAreas`…) ; un POST sans corps est une erreur.

| Paramètre | Comportement documenté [CR] |
|---|---|
| Points de passage | « The maximum allowed number of waypoints is 150. » Chaque point `location` ajoute une `leg` à la réponse ; les points `circle` n'en ajoutent pas. |
| `travelMode` | `car` (défaut), `truck`, `taxi`, `bus`, `van`, `motorcycle`, `bicycle`, `pedestrian`. `bus`, `motorcycle`, `taxi`, `van` sont **BETA**. |
| `vehicleWeight` | kg, entier, défaut 0 ; non nul → restrictions de poids appliquées. |
| `vehicleAxleWeight` | kg, entier ; 0 = ignoré. |
| `vehicleLength/Width/Height` | mètres (float), arrondis au cm ; 0 = ignoré. |
| `vehicleCommercial` | booléen, défaut `false` ; peut interdire certaines routes. |
| `vehicleLoadType` | répétable : `USHazmatClass1..9`, `otherHazmatExplosive`, `otherHazmatGeneral`, `otherHazmatHarmfulToWater`. |
| `vehicleMaxSpeed` | km/h, 0–250 ; 0 = laissé au service. |
| `departAt` | `now` (défaut) ou date-heure ; exclusif avec `arriveAt`. |
| `arriveAt` | date-heure ; exclusif avec `departAt`, `minDeviationDistance`, `minDeviationTime`, `supportingPointIndexOfOrigin`. |
| `traffic` | `true` (défaut) : « Use all available traffic information during routing. » `false` : « Ignore current traffic data during routing », mais « the effect of historic traffic on effective road speeds is still incorporated ». Fermetures et travaux pris en compte jusqu'à 60 jours à l'avance. |
| `computeTravelTimeFor=all` | ajoute `noTrafficTravelTimeInSeconds`, `historicTrafficTravelTimeInSeconds`, `liveTrafficIncidentsTravelTimeInSeconds`. |
| `computeBestOrder` | voir ci-dessous. |
| `routeRepresentation` | `polyline` (défaut), `encodedPolyline` (précision 5 ou 7 via `encodedPolylinePrecision`), `summaryOnly`, `none` (seulement avec `computeBestOrder=true`). |
| `sectionType` | répétable : `carTrain`, `country`, `ferry`, `motorway`, `pedestrian`, `toll`, `tollVignette`, `traffic`, `tunnel`, `carpool`, `urban`, `unpaved`, `lowEmissionZone`, `roadShields`, `speedLimit`, `importantRoadStretch`, `travelMode` (défaut). `tollRoad` est retiré. |
| `report=effectiveSettings` | renvoie `report.effectiveSettings` : paires clé/valeur des paramètres réellement appliqués, défauts inclus. |
| `avoid` | `tollRoads`, `motorways`, `ferries`, `unpavedRoads`, `carpools`, `alreadyUsedRoads`, `borderCrossings`, `tunnels`, `carTrains`, `lowEmissionZones`. |

**`computeBestOrder`** [CR] : « Re-orders the route waypoints with a fast heuristic algorithm to reduce
the overall route length. » Optimalité non garantie ; meilleurs résultats avec `routeType=shortest`.
L'ordre retenu est dans `optimizedWaypoints[]` (`providedIndex`, `optimizedIndex`).
Interdit avec `maxAlternatives > 0` et avec des points `circle`. **Il ne gère ni fenêtres horaires, ni
durées de service, ni capacité, ni précédence, ni arrêts fixes** : la documentation ne mentionne aucune
contrainte de ce type. Il minimise la **longueur**, pas la durée.

**Champs de réponse utiles** [CR] — `routes[].summary` et `routes[].legs[].summary` :
`lengthInMeters`, `travelTimeInSeconds` (inclut le retard trafic, même avec `traffic=false`),
`trafficDelayInSeconds` (écart au trafic fluide, d'après le trafic temps réel), `departureTime` et
`arrivalTime` (« estimated departure/arrival time for the route or leg », en dateTime).
Géométrie : `legs[].points[]` (`latitude`, `longitude`). La réponse peut contenir des champs non
documentés que le client doit tolérer.

**Erreurs** [CR] : `detailedError.code` = `MAP_MATCHING_FAILURE`, `NO_ROUTE_FOUND`, `BAD_INPUT`,
`COMPUTE_TIME_LIMIT_EXCEEDED`… Calcul annulé au-delà d'environ 30 s ([RFAQ]). Les options `avoid`,
`vehicleMaxSpeed < 60` et `maxAlternatives > 0` allongent le calcul ([RFAQ]).

## 2. Matrix Routing API v2

**Modes** [MXI] : synchrone pour les petites matrices ; asynchrone (soumission, statut, téléchargement)
pour les calculs longs. Corps JSON uniquement. Résultats asynchrones conservés **24 heures**, puis 404
([MXI], [MXD]).

| Mode | Point d'accès |
|---|---|
| Synchrone | `POST https://api.tomtom.com/routing/matrix/2?key=…` [MXS] |
| Asynchrone | `POST …/routing/matrix/2/async?key=…` → `jobId` ; `GET` statut ; `GET …/routing/matrix/2/async/{jobId}/result` ([MXA], [MXD]). Gérer 200 et 302 au téléchargement ([MXR]). |

**Taille maximale (cellules = origines × destinations, matrices non carrées autorisées)** :

| Mode | Cellules | Max origines / destinations | Conditions |
|---|---|---|---|
| Sync | 100 | 100 / 100 | aucune restriction de paramètres ni de zone ([MXS], [MXR]) |
| Sync | 200 | 200 / 200 | zone libre si `departAt`/`arriveAt=any`, `traffic=historical`, `routeType=fastest`, `travelMode` car/truck et aucun autre paramètre ; **sinon tous les points dans un carré de 400 km × 400 km** (`OUT_OF_REGION` sinon) [MXS] |
| Sync | 2 500 | 1 000 / 1 000 | **Enterprise uniquement**, mêmes conditions restrictives [MXS] |
| Async standard | 2 500 | 1 000 / 1 000 | mêmes règles de zone que le cas 200 [MXA] |
| Async Enterprise | 100 M | 10 000 / 10 000 | Enterprise uniquement [MXA] |

**Options** [MXS] : `departAt` = date-heure, `any` (défaut) ou `now` ; `arriveAt` = date-heure ou `any`.
`traffic` = `historical` (défaut, temps historiques + fermetures longues) ou `live` (embouteillages et
fermetures courtes aussi) ; `live` est incompatible avec `any` ([MXA]). `routeType` = `fastest` seul.
`travelMode` = `car`, `truck`, `pedestrian`. Mêmes paramètres véhicule que Calculate Route, plus
`vehicleAdrTunnelRestrictionCode` ; `avoid` limité à `tollRoads`, `unpavedRoads`.

**Réponse** [MXS] : `data[]` plat, une entrée par cellule : `originIndex`, `destinationIndex`,
`routeSummary{lengthInMeters, travelTimeInSeconds, trafficDelayInSeconds, departureTime, arrivalTime}`,
`detailedError` en cas d'échec. `departureTime`/`arrivalTime` absents si `any`. `statistics` :
`totalCount`, `successes`, `failures`, `failureDetails`. Contrairement à calculateRoute, la matrice ne
renvoie que des itinéraires totalement réalisables ([MXF]). Limite de calcul ≈ 30 s ([MXF]).

**Facturation** [MXB] : par transactions, pas strictement par cellule.
- Si origines **et** destinations > 5 : transactions = max(origines, destinations) × 5.
- Sinon : origines × destinations.
- Exemples officiels : 5×5 → 25 ; 6×100 → 500 ; 1000×1000 → 5 000.
- Les échecs `MAP_MATCHING_FAILURE` et `NO_ROUTE_FOUND` sont facturés, les autres erreurs non.

Conséquence : une matrice carrée N×N (N > 5) coûte 5N transactions. Une tournée de 40 arrêts plus le
dépôt (41×41 = 1 681 cellules) coûte 205 transactions, mais dépasse les 200 cellules du synchrone : il
faut passer en asynchrone (2 500 cellules).

## 3. Waypoint Optimization API

Statut [WO] : avis du 8 juin 2026 : « This service will be decommissioned on May 31, 2027. All endpoints
will be withdrawn on this date. There is no recommended migration path. » Le calculateur de prix la
marque `isDeprecated`, retrait le 31 mai 2027 ([PRIX]).
Capacités documentées [WO] : POST, 2 à **12 points** (plus sur demande commerciale), contraintes
« truck », d'ordre, « time-related », importance des points, modes car/truck ; objectif : trajet le plus
rapide. Fenêtres horaires, durées de service, capacité, nombre de véhicules : **non précisés**.
QPS par défaut : 1 ([QPS]). **À exclure** : retirée dans moins de sept mois et limitée à 12 points.

## 4. Geocoding / Search

Les endpoints `search/2/*` sont documentés sous « Geocoding API » (TomTom Maps v1) ; une version Orbis
v2 existe et est recommandée pour les nouvelles intégrations ([GEO], [GEO2]).

| Usage | Point d'accès (GET) | Points clés |
|---|---|---|
| Géocodage libre | `https://api.tomtom.com/search/2/geocode/{query}.json?key=…` [GEO] | `countrySet` (ISO alpha-2/3, liste séparée par des virgules), `limit` ≤ 100 (défaut 10), `ofs` ≤ 1900 (2000 résultats au total), `lat`/`lon`/`radius`, `language`, `view`, `entityTypeSet` |
| Géocodage structuré | `…/search/2/structuredGeocode.json?key=…&countryCode=FR&streetNumber=…&streetName=…&municipality=…&postalCode=…` [SGEO] | `countryCode` **obligatoire** ; `limit` ≤ 100 |
| Géocodage inverse | `…/search/2/reverseGeocode/{lat},{lon}.json?key=…` [RGEO] | `radius` 1–50 000 000 m (défaut 10 000), `returnMatchType` → `matchType` = `AddressPoint` / `HouseNumberRange` / `Street` |
| Orbis v2 | `GET https://api.tomtom.com/maps/orbis/places/geocode?query=…` + en-têtes `TomTom-Api-Key`, `TomTom-Api-Version: 2`, `Attributes` [GEO2] | `countryCodesIso2`, `maxResults` ≤ 100 ; **pas de score de confiance documenté** ; `accessPoints` |

**Valider une adresse (v1)** [GEO], [SGEO] : lire `type` (`Point Address`, `Address Range`, `Street`,
`Geography`, `Cross Street`), `matchConfidence.score` (« 1 means a perfect match and 0 - no match »),
`position` (`lat`, `lon`), `entryPoints[]` (`main`/`minor` + position, utile pour l'accès livreur) et
`address.freeformAddress`. Le champ `score` est déprécié. TomTom ne donne **aucun seuil recommandé**
([GBP]) : à calibrer sur nos données. L'API vise les « complete, unambiguous postal addresses » et non la
saisie lettre par lettre (Fuzzy Search pour cela) ([GBP]).

## 5. Traffic API

[TRF] : **Traffic Flow** (« real time observed speeds and travel times for all key roads ») : Flow
Segment Data, tuiles raster et vecteur. **Traffic Incidents** : Incident Details (GET/POST), Incident
Viewport, tuiles raster et vecteur. Fréquence de mise à jour non documentée.
Le routage intègre déjà le trafic : `traffic=true` utilise « all available traffic information » et
`trafficDelayInSeconds` est fourni ([CR]) ; la FAQ annonce l'intégration du trafic temps réel ([RFAQ]).
La matrice offre `traffic=live` ([MXS]). Pour planifier, **aucun appel Traffic séparé n'est nécessaire** ;
Traffic ne sert qu'à afficher une couche ou des incidents.

## 6. Quotas, prix, erreurs

**QPS par défaut** [QPS] : Routing 5, Matrix Routing 10, Waypoint Optimization 1, Search 5, Geocoding 5,
Reverse Geocoding 5, Batch Search 5, Traffic 10, Map display 10 (« tile vs. non-tile » peut différer).
FAQ : « QPS limits range from 5 to 50 » ([PFAQ]). TomTom applique une limite QPS ; relèvement via le
support (CGU art. 14.1, [CGU]).

**Offre gratuite et paiement à l'usage** [PRIX] : plans « Start building » (gratuit, sans carte),
« Pay as you grow » (crédit prépayé), « Enterprise ». Le gratuit est **mensuel, par API, partagé par
toutes les clés du compte** ; au-delà, les requêtes sont bloquées sans crédit prépayé. Les lots (batch)
sont facturés par requête sous-jacente. Prix dégressifs automatiques (EUR, USD disponible), tirés des
données du calculateur de la page :

| Produit | Gratuit / mois | € / 1 000 (palier 1 → 2 → 3) | Bornes des paliers |
|---|---|---|---|
| Routing API | 20 000 | 1,00 → 0,80 → 0,65 | 1 M / 5 M / 10 M |
| Matrix Routing API (transactions) | 2 500 | 3,00 → 2,40 → 1,95 | 100 k / 500 k / 1 M |
| Geocoding API | 20 000 | 1,00 → 0,80 → 0,65 | 1 M / 5 M / 10 M |
| Reverse Geocoding API | 20 000 | 1,00 → 0,80 → 0,65 | 1 M / 5 M / 10 M |
| Search API (génération précédente) | 2 500 | 3,00 → 2,40 → 1,95 | 100 k / 500 k / 1 M |
| Map Display, tuiles vecteur | 200 000 | 0,10 → 0,08 → 0,07 | 10 M / 50 M / 100 M |
| Map Display, tuiles raster | 200 000 | 0,25 → 0,20 → 0,16 | 10 M / 50 M / 100 M |
| Traffic Flow Segment Data | 20 000 | 1,00 → 0,80 → 0,65 | 1 M / 5 M / 10 M |
| Traffic Incidents Details | 2 500 | 2,00 → 1,60 → 1,30 | 1 M / 5 M / 10 M |
| Waypoint Optimization (dépréciée) | 2 500 | 4,00 | — |

Le barème Routing (gratuit 20 000, puis 1,00 / 0,80 / 0,65 €) est confirmé en clair par la FAQ de la
page. Les autres lignes viennent des données du calculateur et doivent être revérifiées avant budget.
Ancienne règle « 2 500 requêtes gratuites par jour » : non retrouvée sur la page actuelle ; les CGU
parlent encore de « Free daily limits… expire at the end of each month » (art. 8.5, [CGU]). **Ambigu.**

**Codes HTTP** :

| Code | Sens documenté | Conduite |
|---|---|---|
| 400 | paramètres invalides ou exclusifs, points non reliés ou trop loin d'une route [CR] | ne pas réessayer ; corriger |
| 403 | « Forbidden / Not authorized / Account inactive » [CR] ; matrice : clé absente, inactive, non autorisée **ou quota épuisé**, ou appel en HTTP [MXS] ; refus de domaine [SDKERR] | ne pas réessayer ; alerter |
| 408 | matrice sync : rien calculé avant le délai, « Please retry », sinon async ou matrice plus petite [MXS] | réessayer une fois puis passer en async |
| 414 | URI trop longue [CR] | passer en POST |
| 429 | « Too many requests… for the supplied API Key » [CR] ; limites dépassées [PFAQ] ; `TOO_MANY_MATRIX_REQUESTS` [MXS] | réessayer avec backoff |
| 500/502/503/504 | erreur interne, parfois délai de calcul [CR] | réessayer avec backoff |
| 596 | « Service not found » : nom d'hôte ou chemin incorrect [CR], [MXS] | bug de configuration ; ne pas réessayer |

Backoff recommandé : le SDK JS de TomTom ne réessaie que 429, 5xx et les erreurs réseau, en
backoff exponentiel avec gigue, et respecte `Retry-After` ([SDKERR], [SDKKEY]). 403 n'y est pas
réessayable ([SDKERR]). Reproduire ce schéma côté Laravel (job en file, 3 à 5 tentatives).

## 7. Conditions d'utilisation : cache, stockage, carte tierce

Source unique : TomTom Portal Terms & Conditions [CGU]. Clauses citées mot pour mot.

- **Résultats** : « "Results" means any information delivered by the Maps APIs in response to a
  request and which, without limitation may include geocodes and reverse geocodes, map data tiles and
  route information. » Les distances, durées et géométries sont donc des Résultats.
- **Cache** (art. 11.4) : « The caching or storing of any Results shall be prohibited except that you
  may cache Results delivered by the Licensed Products provided that: 11.4.1. such Results may only be
  cached in clients where the control headers are present in the Result; 11.4.2. such Results must not
  be cached in clients for longer than the maximum age period indicated in such cache control headers;
  11.4.3. where supported in the Permitted Solution, client caches should be invalidated when a content
  update has occurred. Nothing under Clause 11.4 entitles any form of caching for the purpose of scaling
  results to serve multiple clients or users. »
- **Base dérivée** (art. 11.6.1) : interdit d'utiliser le contenu « for the creation of any secondary or
  derived database populated wholly or partially with your data and/or data supplied or created by any
  third party ».
- **Usage permis** : « "Permitted Solution" means any desktop, mobile or web application licensed to end
  users and which includes Asset Management Functionality », définie comme incluant « tracking, routing
  and route optimization » d'actifs mobiles (véhicules, colis). Tricolis entre dans ce cadre.
- **Navigation** (art. 2.1) : la licence exclut « any Automotive Usage or Navigation Functionality except
  as specifically permitted to you by TomTom under a separate written agreement ». Navigation
  Functionality = « the real-time provision of directions (whether visual or verbal) that guide a user
  through each turn in a route… based on the user's current location ».
- **Attribution** (art. 17.3) : ne pas masquer les logos et mentions générés automatiquement ; « For all
  other Maps API services, you agree to implement to the TomTom Copyright API in order to generate the
  applicable copyright and logo attribution » (endpoint `GET https://api.tomtom.com/map/2/copyrights`,
  [COPY]).
- **SDK** (art. 4.2) : les SDK ne doivent pas être utilisés avec des API tierces similaires aux Maps APIs.

**Réponses aux questions** :
1. *Stocker distances, durées et géométries en base ?* Les CGU standard l'**interdisent** en dehors du
   cache client borné par `Cache-Control: max-age`. La documentation de Calculate Route et de Matrix ne
   dit pas si ces réponses portent un `Cache-Control` (les tuiles en portent un, [TILE]). **Non vérifié** :
   inspecter les en-têtes lors d'un appel de test fait par l'équipe.
2. *Les envoyer à l'application mobile pour un usage hors ligne ?* Le cache « in clients » est permis
   dans la limite du `max-age`. Envoyer à un chauffeur la tournée calculée pour lui reste défendable.
   Réutiliser un même résultat pour plusieurs tournées ou utilisateurs est explicitement exclu
   (« scaling results to serve multiple clients or users »). Durée : aucune durée fixe, seulement le
   `max-age` (les 90 jours de l'art. 11.6.12 visent les données cartographiques téléchargées, pas les
   Résultats).
3. *Afficher sur une carte non TomTom (OSM + Leaflet) ?* **Aucune clause trouvée** qui l'interdise pour
   les API REST. L'art. 4.2 ne vise que les SDK. L'attribution TomTom (art. 17.3) reste due. **Ambigu**,
   à confirmer par écrit. La politique d'usage des tuiles OSM n'a pas été étudiée ici.
4. Conclusion : pour garder matrices et ETA en base au-delà du `max-age`, obtenir une **dérogation écrite
   ou un contrat Enterprise** qui le prévoit (CGU, en-tête : un accord écrit séparé prévaut).

## 8. Affichage de carte

- **Tuiles raster utilisables par Leaflet** [TILE] :
  `https://{a-d}.api.tomtom.com/map/1/tile/{layer}/{style}/{z}/{x}/{y}.png?key=…&tileSize=256|512`.
  Couches `basic`, `hybrid`, `labels` ; styles `main`, `night` ; zoom 0–22. Réponses avec `Cache-Control:
  max-age`, `ETag`, `Expires` ; `If-None-Match` → 304. Prix : 0,25 €/1 000 tuiles après 200 000 gratuites
  par mois ([PRIX]).
- **SDK Web** : Maps SDK for Web V6 déprécié le 1er février 2025, CDN retiré le 1er février 2026 ; le
  successeur `@tomtom-org/maps-sdk` repose sur MapLibre GL JS ([migration](https://docs.tomtom.com/maps-sdk-js/guides/migration/v6-to-new-sdk)).
  Il est en **Public Preview**, version 1.0.0-rc.7 ([SDKJS]). Il ne cite pas Leaflet.
- **Clé dans le navigateur** : « Anyone who opens the page can read the key and use it from their own
  application, on your bill. » ([SDKKEY]). Restriction par domaine (liste blanche, joker `*`, fondée sur
  CORS) et restriction par produit ([KEY]) ; la liste blanche « does not stop a non-browser client »
  ([SDKKEY]). Rotation : l'ancienne clé reste valide jusqu'à 30 jours ([KEY]). Seul un proxy serveur
  retire la clé de la page, et il doit être protégé ([SDKKEY]).

## 9. Navigation mobile

- **Navigation SDK** : natif Android ([intro Android](https://docs.tomtom.com/navigation/android/introduction/introduction))
  et iOS ([intro iOS](https://docs.tomtom.com/navigation/ios/introduction/introduction)). Il offre du
  guidage vocal et visuel, des restrictions poids lourd et des cartes hors ligne. Android : évaluation
  libre de 3 mois puis « Contact Sales » pour un usage commercial. iOS : « available by request only ».
  **Aucune mention de React Native ou d'Expo** : il faudrait un module natif maison (Expo prebuild).
  Les CGU excluent la Navigation Functionality sans accord écrit séparé (art. 2.1, [CGU]).
- **Application externe** (aucune clé requise) :
  - Google Maps : `https://www.google.com/maps/dir/?api=1&destination=lat,lon&travelmode=driving&dir_action=navigate&waypoints=…`.
    Jusqu'à 3 points intermédiaires sur navigateur mobile, 9 ailleurs ; « You don't need a Google API
    key » ([Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)).
  - Waze : `https://waze.com/ul?ll=lat,lon&navigate=yes` ; `waze://` seulement si Waze est installé ;
    plusieurs arrêts non documentés ([Waze](https://developers.google.com/waze/deeplinks)).
  - Apple Maps (iOS 18.4+) : `https://maps.apple.com/directions?destination=…&waypoint=…&mode=driving`,
    `waypoint` répétable ([Apple](https://developer.apple.com/documentation/mapkit/unified-map-urls)).
  - TomTom GO : **aucun schéma d'URL documenté officiellement** (seulement
    `tomtomgo://x-callback-url/navigate?destination=` dans un script communautaire, non vérifié).

---

## Recommandations pour Tricolis

**(a) Distances et durées par étape avec trafic** : un seul `POST /routing/1/calculateRoute` par
tournée, avec les arrêts **dans l'ordre fixé par notre optimiseur**. Paramètres : `computeBestOrder=false`,
`travelMode=truck` ou `van` (BETA) plus les dimensions du véhicule et `vehicleCommercial=true`,
`departAt` = heure de départ prévue, `traffic=true`, `computeTravelTimeFor=all`,
`routeRepresentation=encodedPolyline` (ou `summaryOnly` si aucune carte), `report=effectiveSettings`
pour la traçabilité. On lit `legs[].summary` pour les ETA. Coût : 1 requête Routing quel que soit le
nombre d'arrêts (≤ 150). La facturation par point n'est pas documentée : le présumer d'après le
libellé « Per request » ([PRIX]).

**(b) Matrice pour l'optimiseur maison** : Matrix v2, `travelMode=truck`, paramètres véhicule,
`traffic=historical`, `departAt` = début de créneau (pas `any`, pour obtenir `departureTime`).
- ≤ 10 points (≤ 100 cellules) : synchrone sans restriction.
- 11–14 points (≤ 200 cellules) : synchrone dans un carré de 400 km.
- 15–50 points (≤ 2 500 cellules) : asynchrone (soumission, puis statut, puis téléchargement dans les
  24 h), en job Laravel.
- Au-delà de 50 points : découper par zone ou souscrire Enterprise.
Fenêtres horaires, durées de service, capacité, précédence et arrêts fixes restent **dans notre
solveur** : aucune API TomTom disponible ne les gère (§1, §3). Valider ensuite l'ordre trouvé par un
calculateRoute avec `traffic=true` et le `departAt` réel (a).

**(c) Validation d'adresse** : `structuredGeocode` avec `countryCode=FR` à partir des champs saisis.
Accepter si `type ∈ {Point Address, Address Range}` et `matchConfidence.score` ≥ seuil (à calibrer,
aucun seuil officiel) ; sinon validation manuelle. Garder `entryPoints[main]` comme point de livraison.
Géocoder **une fois, à la saisie ou à la modification**, jamais au moment de planifier.

**Maîtrise des coûts** :
- Matrices carrées de plus de 5 points (5N transactions au lieu de N²).
- Une matrice par tournée ou par zone, pas par paire.
- Ne pas envoyer de points dont le géocodage a échoué : `NO_ROUTE_FOUND` et `MAP_MATCHING_FAILURE`
  sont facturés.
- Regrouper en asynchrone.
- Limiter le débit côté Laravel (rate limiter Redis à 4 req/s pour Routing, 8 pour Matrix, sous les QPS).
- Clés distinctes par environnement.
- Ordre de grandeur : 20 tournées × 40 arrêts × 22 jours = 440 matrices × 205 = 90 200 transactions, soit
  environ 263 € au palier 1 (après 2 500 gratuites), plus 440 calculateRoute couverts par la gratuité Routing.

**Clé de cache (conforme à l'art. 11.4)** :
`tomtom:{api}:{v}:{sha256(paramètres normalisés : coordonnées arrondies à 5 décimales, ordre des
points, travelMode, dimensions véhicule, traffic, departAt arrondi au quart d'heure)}`.
- Durée de vie = `min(max-age de la réponse, fin de la tournée)` ; **aucun cache si l'en-tête est absent**
  (11.4.1).
- Portée : une tournée, sans partage entre tournées ou clients (« scaling » interdit).
- Invalidation : modification ou ajout d'adresse, changement de véhicule, de dépôt, d'heure de départ ou
  d'ordre des arrêts, retard réel du chauffeur, clôture de la tournée (purge), changement de version
  d'API. Stocker les métadonnées (date, effectiveSettings) pour l'audit, sans les valeurs au-delà du TTL.
- Notre propre plan (ordre des arrêts, créneaux promis) est une donnée métier. Les ETA bruts TomTom
  doivent rester éphémères tant que TomTom n'a pas donné d'accord écrit (§7).

**Ne jamais envoyer au navigateur ni au mobile** :
- la clé Routing, Matrix ou Geocoding (proxy Laravel authentifié, avec quota par utilisateur) ;
- le fichier `.env` ;
- les matrices brutes ;
- les réponses `report.effectiveSettings`.
Si des tuiles TomTom sont affichées, utiliser une clé séparée limitée à Map Display, avec liste blanche
de domaines et quota. Aucune clé TomTom dans le bundle Expo : la navigation passe par un lien externe
(Google Maps, Waze ou Apple Maps), et la géométrie arrive par notre API, dans la limite du `max-age`.

**Non vérifié** : présence et valeur de `Cache-Control` sur les réponses Routing et Matrix ; facturation
de calculateRoute selon le nombre de points ; licéité écrite d'un affichage sur fond OSM ; schéma
d'URL TomTom GO ; limites QPS réelles du compte (visibles dans MyTomTom).

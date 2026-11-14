# TRICOLIS V2 — Audit mobile, corrections métier et planification TomTom

Rapport de synthèse du mandat (branche `feature/mobile-app`, novembre 2026). Rien n'a été poussé, fusionné ni déployé.
Chaque section renvoie au document détaillé ; ce rapport dit ce qui a été fait, ce qui a été vérifié, et ce qui ne l'a pas été.

## 1. Rapport d'audit mobile

| Point | Constat | Correction | Commit |
|---|---|---|---|
| A1 Encaissement | Pas de back-office, pas de refus motivé, une commande engagée restait modifiable dans ce qui touche l'argent | Module complet (§4) | `e717a59` |
| A2 Poids / volume | Trois calculs concurrents de la charge (planification, actions d'arrêt, carte mobile) | Source unique `TourLoad` (§3) | `57be21f` |
| A3 Reprise après fermeture | Une fin de service pouvait partir deux fois (double tap, reprise) | Garde anti-doublon de `endService` ; 7 cas de reprise testés (fermeture forcée, heures hors ligne, reconnexion, réaffectation, signature, encaissement en brouillon, changement de compte) | `09e79aa` |
| A4 Parité dépôt | 7 écarts sans décision métier | Comblés (§2) | `8890525` |
| A5 Échec intermittent `ReintegrationTest` | Cause : deux cycles d'anomalie dans la même seconde (horodatage à la seconde) confondus par `AnomalyStockHold::regularizedHolds` | Ordre par ULID ; test déterministe qui échouait avant la correction | `55a998c` |
| Vu sur émulateur | « Distance restante » oubliait le retour au dépôt (8,3 km au lieu de 16,9 km avant le premier arrêt) | Le tronçon de retour est servi et compté | `296a113` |
| Vu sur émulateur | Créneaux décalés du fuseau de l'organisation (09:00–19:00 au lieu de 08:00–18:00 à Casablanca) | Lecture en heure murale | `296a113` |
| Vu en revue | Réordonner les arrêts (query builder) ne périmait pas l'estimé : le chauffeur gardait les ETA de l'ancien ordre | Invalidation explicite dans `ReorderTourStopsAction` | `1fc7edb` |
| Vu en revue | La clôture partielle du back-office n'envoyait pas le motif devenu obligatoire (422) | Motif saisi et envoyé | `bbfdb8b` |

## 2. Matrice de parité dépôt (AppIndoor APPFLOW)

Document : [`docs/mobile/parite-depot-appindoor.md`](mobile/parite-depot-appindoor.md) — 62 fonctions legacy, état au 2026-11-13 en tête.

- Comblés : écarts 1 (clôture partielle motivée, signée, droit distinct `receptions.close_partial`), 2 (colis inconnu signalé,
  traité au back-office, audité), 5 (vue par commande), 6 (photos multiples consultables), 7 (bilan reçus / non rangés),
  11 (mode de saisie tracé), 12 (recherche des tournées).
- Règle respectée : **un scan ne crée jamais ni réception ni colis**. Les imports (IKEA, Schmidt…) créent réceptions,
  commandes et colis avant la confirmation physique ; un code inconnu devient un signalement, pas une création.
- Comblés ensuite avec les options recommandées (`c27e13b`, `8ceb217`, `bbfdb8b`) :
  - 3 : un constat « endommagé » ouvre une anomalie « endommagé » (idempotente, sans mouvement de stock) ;
  - 4 : créations exceptionnelles de réception, de colis et d'association, au back-office seulement, chacune avec son
    droit, un motif, une trace (`exceptional_creations`, aucun `ALTER`) et un audit
    ([`docs/receptions/creations-exceptionnelles.md`](receptions/creations-exceptionnelles.md)) ;
  - 8 : causes de dommage codées, exigées sur l'application, proposées au back-office ;
  - 13 : emplacement « temporaire ».
- En attente de décision métier : 9 (quai), 10 (imprimante), 14 à 19 (palettes et unités UV/UC/UR, inventaire, expédition
  inter-agences, récupération client, commandes de sortie, regroupement).

## 3. Poids et volume

Document : [`docs/planning/charge-tournee.md`](planning/charge-tournee.md). Une règle, une implémentation (`TourLoad`,
`TourLoadSum`, `TourStopLoads`, `TourLoadRows`) : un colis compte une fois même servi par plusieurs services, une palette
avec ses ancêtres, seules les affectations actives comptent ; charge restante et pic par arrêt. Totaux, ressources API,
carte mobile, portail fournisseur et alerte de capacité TomTom lisent la même source. Tests : `TourLoadTest`,
`TourLoadEntryPointsTest`, `ProviderTourLoadTest` (colis sur plusieurs services, tournées multi-commandes).

## 4. Encaissements

Document : [`docs/collections/README.md`](collections/README.md). Attendu / déclaré / validé / refusé / restant par
devise ; moyens par organisation ; déclaration hors ligne idempotente (`operation_id`), **toujours provisoire** jusqu'à
validation ; validation ou refus motivé par un responsable ; justificatifs ; historique ; doublons possibles ; liste
filtrable (client, commande, chauffeur, prestataire, période, statut). Une commande n'est verrouillée que pour ce qui touche
son argent (annulation, suppression, devise, client, retrait du service engagé).

## 5. Intégration TomTom

Document : [`docs/planning/tomtom-integration.md`](planning/tomtom-integration.md). Laravel seul appelle TomTom ; la clé
reste au serveur (jamais dans une réponse, un journal ni un bundle). Choix du fournisseur par organisation
(`organization_api_configurations`), sans système concurrent. En test sans `Http::fake` (Playwright), TomTom n'est jamais choisi.

## 6. APIs TomTom et limites

Document : [`docs/planning/tomtom-apis.md`](planning/tomtom-apis.md) — Calculate Route (150 points), Matrix v2 (sync 100/200
cellules, async 2 500), Structured Geocode ; quotas et tarifs ; Waypoint Optimization écartée (12 points, retirée le 31/05/2027).

**Constat vérifié en appel réel** : Calculate Route répond `Cache-Control: no-cache`. Le code le lit strictement (durée de vie
nulle) : avec TomTom, l'estimé est affiché mais **pas conservé**, donc **pas envoyé au téléphone** pour le hors-ligne. Avec le
fournisseur historique, il est conservé 24 h et synchronisé. Au sens HTTP, `no-cache` impose une revalidation, pas
l'interdiction de stocker : **à trancher juridiquement** avec les CGU (art. 11.4) avant de changer ce comportement.

## 7. Fonctionnement de l'optimisation

Matrice TomTom (une par proposition) + solveur maison : insertion, 2-opt, Or-opt, budget 3 s, déterministe, jamais pire que
l'ordre actuel. Contraintes : fenêtres (dures avec repli), précédence chargement → livraison, capacité, durées, arrêts
verrouillés (choisis, ou déjà arrivés / faits), départ et retour. Proposition seulement : gains affichés avant
acceptation ; refus d'une tournée commencée ou modifiée depuis (409), confirmation exigée pour une tournée confirmée (422).
Exemple réel (copie de démonstration, tournée Genève → Lausanne → Zurich → Berne → Bâle) : 786,5 km / 642 min de conduite et
2 arrêts en retard → 653,4 km / 554 min et 1 arrêt en retard. Limites : pas de priorité métier (aucune donnée n'en porte),
pas de répartition entre tournées, heuristique sans garantie d'optimum.

## 8. Back-office

- Tournées : carte (tracé, arrêts numérotés, tronçons, ETA, créneaux, alertes de retard, pauses), liste, résumé de journée,
  « Recalculer distances et horaires », « Optimiser l'ordre » (comparaison avant / après, arrêts à verrouiller).
  `/planning` et `/tours/:id` mènent désormais à la carte des tournées.
- Encaissements : `/billing/collections` et fiche ; action « Encaissement » sur le service d'une commande.
- Réceptions : traitement des colis inconnus signalés.
- Fil d'Ariane nommé d'après le menu (« Facturation / Encaissements »).

## 9. Application chauffeur et dépôt

- Mes tournées : départ, date, distance, durée estimée, poids, volume, progression, disponibilité hors ligne.
- Arrêts de la tournée : schéma du tracé, distances et durées totales et restantes (retour compris), prochain arrêt et son
  ETA, fin prévue, date du calcul (« hors ligne, ce sont les dernières reçues »).
- Détail d'arrêt : client, contact, adresse, ETA, début et durée des prestations, départ estimé, tronçon, créneau, colis.
- « Naviguer vers l'arrêt » : Google Maps, Waze (et Plans sur iOS). **Aucune navigation guidée embarquée** ; hors réseau,
  ces applications ne guident que si leurs cartes sont téléchargées.
- Dépôt : signalement de colis inconnu, clôture partielle signée, photos, vue par commande, recherche de tournée.

## 10. Résultats de tests

| Suite | Résultat | Remarque |
|---|---|---|
| Pest ciblé (encaissements, planification, réceptions, mobile, tournées, portails, intégrations, anomalies) | 1 424 / 1 426 puis corrigés | Échecs : test TomTom dépendant de la date du jour, `Referentials` sans contexte mobile |
| Pest TomTom | 84 / 84 | `Http::fake` uniquement, aucun appel réel |
| Pest complet | **3 707 / 3 707** (17 736 assertions, ≈ 1 h 25) | relancé détaché le 2026-11-14 après `1463f6d` (écarts 3, 4, 8, 13, refactor, motif de clôture partielle) ; le passage précédent après `2c2a9a3` donnait 3 662 / 3 662 |
| Vitest back-office | 943 / 943 | |
| Vitest portail fournisseur | 76 / 76 | |
| Jest mobile | 1 175 / 1 175 | délai porté à 180 s : à 5 s, des tests d'écran expirent quand la machine est chargée |
| TypeScript, ESLint / oxlint | propres | back-office, portails, mobile |
| Playwright back-office | 13 / 13 | `package-anomalies` : attente allongée après rechargement (`artisan serve` sert à la file) |
| Playwright portail client | 16 / 16 | |
| Playwright portail fournisseur | 17 / 17 | |
| Migrations | rejouées sur une copie restaurée de la base de dev | `rollback --step=4` puis `migrate` : schéma et comptes de lignes identiques |
| Maestro | **non exécuté** | parcours vérifiés à la main par un pilote `adb` : ce ne sont pas des tests Maestro |

## 11. Captures

Prises le 2026-11-13 (back-office : Chromium 1440×900 ; mobile : émulateur Android 15, build debug à JS embarqué). Les écrans
TomTom ont été pris sur une **copie** de la base de développement où une organisation a été basculée sur TomTom ; la base
de développement n'a pas été modifiée. Fichiers : [`docs/captures/2026-11-13/`](captures/2026-11-13/).

| Capture | Ce qu'elle montre |
|---|---|
| `web-01-carte-fournisseur-historique` | Carte d'une tournée, fournisseur historique (TRC GPS + OSRM) |
| `web-02-carte-tomtom` | Même tournée calculée par TomTom (camion, trafic du 16/11) |
| `web-03-horaires-alertes` | Horaires par arrêt, alertes hors créneau, détail des durées |
| `web-04-proposition-optimisation-tomtom` | Ordre actuel / ordre proposé, gains avant acceptation |
| `web-05-encaissements` | Liste des encaissements et ses filtres |
| `mobile-01-mes-tournees` | Carte de tournée du chauffeur |
| `mobile-02-itineraire` | Itinéraire : total, restant (retour compris), prochain arrêt |
| `mobile-03-detail-arret` | Détail d'arrêt : ETA, prestations, tronçon, créneau corrigé |
| `mobile-04-naviguer` | Choix de l'application de navigation |
| `mobile-05-hors-ligne` | Mode avion : estimations conservées et datées |

### Essai sur téléphone réel (2026-11-14)

Huawei STK-L21, Android 10, build debug ARM64 à JavaScript embarqué, API de test jointe par le câble USB (`adb reverse`),
base `tricolisweb_test_device` semée par `DemoMobileSeeder`. Gestes faits à la main par `adb` (pas Maestro).
Captures : [`docs/captures/2026-11-14-telephone/`](captures/2026-11-14-telephone/).

| Parcours | Résultat |
|---|---|
| Connexion agent de dépôt, synchronisation | OK |
| Constat « endommagé » sans cause | Refusé à l'écran : « Choisissez la cause du dommage » |
| Constat « endommagé », cause « Écrasé » | OK ; anomalie `damaged` source `reception` ouverte au serveur, annoncée sur la ligne |
| Rangement sur un emplacement « Temporaire » | Badge et explication affichés ; rangement reçu par le serveur |
| Connexion chauffeur, Mes tournées | OK (distance, durée prévue, poids, volume, progression) |
| Itinéraire sans calcul disponible | Message explicite, aucune valeur inventée |
| Itinéraire calculé (fournisseur historique TRC GPS + OSRM, configuration de dev recopiée dans la base de test) | Tracé, 579 km, durée estimée, restant retour compris, prochain arrêt et son ETA, fin prévue, date du calcul |
| « Naviguer vers l'arrêt » → Google Maps | Google Maps s'ouvre en mode itinéraire vers l'arrêt |
| Serveur injoignable | Indicateur « Serveur : Injoignable », arrêts toujours lisibles |

Non vérifié sur le téléphone : estimations TomTom (désactivé en environnement de test sans simulation ; vérifié au
back-office), caméra et douchette réelles, signature, photos, mode avion (non pilotable par `adb` sous Android 10).

## 12. Limites et vérifications terrain restantes

- **Non testé** : iOS, build de production signé, Maestro (à installer par l'utilisateur), un seul téléphone Android (Huawei, Android 10).
- **Juridique** : stockage des résultats TomTom (§6) ; tant qu'il n'est pas tranché, pas d'ETA TomTom hors ligne.
- **Décisions métier** : écarts dépôt 9, 10, 14–19 ; priorités de livraison pour l'optimisation ; réclamation depuis le
  dépôt et état « refusé » laissés hors périmètre.
- **Données de développement** : codes de statut hérités sans libellé (« IN_PROGRESS ») ; comptes chauffeur au statut
  « invité » refusés par l'application (comportement attendu).
- **Terrain** : précision du géocodage (seuil `TOMTOM_MIN_MATCH_CONFIDENCE` à calibrer), temps de service réels,
  pause réglementaire, gabarit des camions (paramètres véhicule), coût mensuel réel des matrices.
- **Code** : `RoutingService`, `GeocodingService`, `OrganizationController`, qui dépassaient déjà 200 lignes, ont été
  découpés (`d6ac862`).

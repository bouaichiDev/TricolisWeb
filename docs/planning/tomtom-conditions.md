# TomTom : conditions contractuelles et données conservées

Vérification faite le 2026-11-14 sur les documents publiés par TomTom. Ce n'est pas un avis juridique : les
points du §5 sont à confirmer avec TomTom (commercial ou juridique) avant d'ouvrir un droit.

## 1. Documents applicables

- **TomTom Portal Terms & Conditions**, https://docs.tomtom.com/legal/terms-and-conditions (les anciennes adresses
  developer.tomtom.com y redirigent). Page sans numéro de version ni date ; TomTom peut la modifier sans
  prévenir (art. 24). Cocontractant : TomTom Global Content B.V., droit néerlandais (art. 25.2).
- **Third Party Product Terms (2026.09)**, https://www.tomtom.com/en_gb/thirdpartyproductterms/ : clauses minimales
  à reprendre dans nos conditions d'utilisation (art. 12).
- Aucune condition propre à Routing, Matrix ou Search n'est publiée.
- **Un contrat écrit séparé avec TomTom prime** sur ces conditions (préambule) : c'est la voie pour obtenir un
  droit de conservation.

## 2. Ce que disent les clauses

- **Art. 1** : les « Results » sont toute information rendue par les API, « geocodes and reverse geocodes, map data
  tiles and route information » compris.
- **Art. 11.4** : « The caching or storing of any Results shall be prohibited », sauf cache **client** :
  - 11.4.1 seulement si l'en-tête de contrôle de cache est présent ;
  - 11.4.2 pas plus longtemps que son âge maximal ;
  - 11.4.3 invalidé à la mise à jour du contenu ;
  - aucun cache « for the purpose of scaling results to serve multiple clients or users ».
- **Art. 11.6.1** : pas de base dérivée ou secondaire alimentée par les Results.
- **Third Party Product Terms** : pas de « digital map database », dont les latitudes et longitudes d'adresses.
- **Art. 17.3** : attribution et logos TomTom obligatoires à l'affichage.
- **Art. 2.2** : la licence d'évaluation est limitée aux tests internes, pas à la production.

En-têtes documentés : Calculate Route rend `Cache-Control: no-cache, no-transform`, sans max-age. Matrix v2,
Geocode et Reverse Geocode ne documentent aucun `Cache-Control`.

## 3. Séparation appliquée dans Tricolis

| Donnée | Nature | Conservée ? |
|---|---|---|
| Adresse saisie, point placé à la main, point d'un autre géocodeur | Tricolis | oui |
| Ordre des arrêts décidé par le planificateur ou accepté d'une proposition | Tricolis | oui |
| Heures réelles, traces GPS, preuves | Tricolis | oui |
| Coordonnées rendues par le géocodage TomTom | Result | non, sans droit `geocodes` |
| Distances, durées, tracé, ETA d'un itinéraire TomTom | Result | non (cache borné par l'en-tête, en pratique 0) |
| Distances et durées rangées sur la tournée (`tour_periods`, totaux) | Result | non, sans droit `route_plan` |
| Chiffres et gains d'une proposition d'optimisation | Result | non, sans droit `proposal_metrics` |
| Indicateurs « meilleur ordre » et « contrainte bloquante » d'une proposition | dérivé booléen | oui (relu à l'acceptation) |

Réglage : `TOMTOM_STORAGE_RIGHTS` (vide par défaut), valeurs `geocodes`, `route_plan`, `proposal_metrics`,
séparées par des virgules. **Ne l'ouvrir qu'avec un accord écrit de TomTom.** Code : `TomTomStorageRights`.

Effets sans droit :
- **Géocodage** : TomTom ne situe pas l'adresse ; le géocodeur historique (TRC GPS) le fait s'il est configuré.
  La validation d'adresse TomTom reste disponible, en lecture, sans rien écrire.
- **Itinéraire** : l'estimé se calcule à la demande et n'est pas rangé ; la tournée ne garde pas de distance TomTom.
  Chaque consultation coûte donc un appel (limité par la cadence `qps`).
- **Optimisation** : seule la proposition d'ordre est rangée ; les chiffres ne vivent que dans la réponse ;
  l'audit d'acceptation ne garde plus les gains chiffrés.
- **Sans en-tête de cache**, la durée de vie d'un résultat est nulle (correction du 2026-11-14 : elle retombait
  avant sur 24 h).
- **Données rangées avant le réglage** : `php artisan tricolis:purge-route-estimates` efface les chiffres TomTom
  des propositions. Les points d'adresses et les périodes de tournée rangés avant ne portent pas leur source : on
  ne peut pas les distinguer (§5, question 6).

## 4. Hors ligne sur mobile

Sans droit, aucune ETA TomTom n'est rangée sur l'appareil : le chauffeur voit l'ETA en ligne, et hors ligne le
dernier estimé du fournisseur historique ou rien. Aucune valeur n'est inventée.

## 5. Questions à poser à TomTom

1. Un cache côté serveur, par organisation et partagé entre ses utilisateurs, est-il un cache « client » ?
2. `no-cache` sans max-age et en-tête absent : faut-il lire zéro (lecture retenue) ?
3. Conserver les géocodes de nos propres adresses : droit payant possible ? Sinon, autre source (Base Adresse
   Nationale, à vérifier) ?
4. Distances, durées et heures prévues validées par le planificateur, distances facturées : Results ou données
   à nous ?
5. Affichage de Results sur un fond de carte non TomTom (l'autorisation de l'ancien art. 13.5 a disparu).
6. Données déjà rangées sans source connue (`addresses.latitude/longitude`, `tour_periods`) : les effacer ?
   Tracer la source demanderait un `ALTER` de `addresses`, à décider.
7. Le palier gratuit couvre-t-il un usage en production (art. 2.1 et 2.2) ? Fonctions chauffeur et
   « Navigation Functionality » exclue (art. 2.1) ?
8. Référence datée de la version des conditions applicable à notre compte.

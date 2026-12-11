# Charge d'une tournée

Poids, volume, nombre de colis d'une tournée, et charge restante à bord.
Une seule règle, une seule implémentation : `App\Modules\Tours\Services\TourLoad`
(calcul pur : `TourLoadSum`, résultat : `App\Modules\Tours\DTOs\TourLoadFigures`,
prévision arrêt par arrêt : `TourStopLoads`, lectures communes : `TourLoadRows`).

## Avant

Deux calculs concurrents écrivaient `tours.total_*`, le dernier appelé gagnait :

- `TourTotals` (planification) sommait **tous** les colis des commandes présentes,
  liés ou non au service planifié, palettes **et** cartons qu'elles contiennent ;
- `RecalculateTourTotals` (actions d'arrêt, de service, de période) sommait
  `order_services.weight/volume/package_count` : une livraison et son chargement
  auto (qui recopie toute la commande) comptaient deux fois.

La carte mobile (`TourCards`) avait un troisième calcul, avec repli sur `tours.total_*`.

## La règle

Périmètre : les colis liés par `order_service_packages` aux services affectés
**activement** (`tour_stop_services.is_active_assignment`) aux arrêts de la tournée.

1. Un colis compte **une fois**, même servi par plusieurs services de la tournée
   (livraison + chargement, deux prestations).
2. Un colis dont un **ancêtre** (`parent_package_id`, chaîne entière) est aussi
   porté ne compte pas : la palette pèse déjà ses cartons. Un carton porté sans
   sa palette compte.
3. On ne somme **jamais** les lignes de commande ni les articles.
4. Nombre de colis = colis distincts retenus (unités de manutention : une palette
   et ses cartons portés ensemble font 1).
5. Poids et volume = somme des mesures des colis retenus. Une mesure nulle,
   négative ou absente rend le total **incomplet** (`weightComplete` /
   `volumeComplete` à `false`) : c'est un minimum, affiché « ≥ ».
6. Un service **sans aucun colis lié** (montage, prestation pure, ou données sans
   colis) compte son propre contenu déclaré (`order_services.weight`, `volume`,
   `package_count`), jamais en plus de ses colis. Déclarant des colis sans poids
   ou volume, il rend le total incomplet ; une prestation à 0 colis n'y change rien.
7. Exceptions, car `EnsureLoadingService` recopie dans le **chargement** (service
   dont le code figure dans `planning.loadingServiceCodes`, cf. `LoadingServices`)
   le contenu et les colis de toute la commande :
   - un chargement sans colis lié n'apporte rien s'il partage la tournée avec une
     autre prestation de sa commande ;
   - une prestation sans colis lié n'apporte rien si un chargement de sa commande,
     sur la tournée, porte des colis (ce sont les mêmes marchandises).

## Charge restante

« Après livraison ou déchargement » : les colis retenus dont aucune ligne sur la
tournée n'est dans un statut hors camion :

- `config('mobile.depot.gone_statuses')` (livré) ;
- `config('mobile.returns.unloaded')` et `config('mobile.returns.returned')`.

Refusé, non livré, chargé, préparé ou en attente restent à bord (avant le départ,
la charge restante est donc la charge entière). Un service sans colis (règle 6)
sort de la charge restante quand son statut est dans `mobile.driver.service_final`.

## Réservation (composition en cours)

Inchangé : tant que `tours.locked_by` est posé, `TourTotals` et
`RecalculateTourTotals` n'écrivent rien. Les ressources servent alors les
colonnes figées, complétude `null`, `remaining` `null`, `frozen: true` ; celui qui
compose (`includePending` dans la liste) voit le calcul vivant. La carte mobile
garde des booléens (`true` quand figé).

## Où c'est utilisé

| Endroit | Usage |
|---|---|
| `Planning\Actions\TourTotals` | écrit `total_weight`, `total_volume`, `total_packages` (planifier, déplanifier, statut, libération) |
| `Tours\Actions\RecalculateTourTotals` | idem, plus `distance_meters` (arrêts, services, périodes, itinéraire) |
| `TourListResource`, `TourDetailResource` | `totalWeight/Volume/Packages` (colonnes) + `load` |
| `ProviderTourResource` | `totals` (colonnes) + `load` |
| `Mobile\Sync\TourCards` | `weightKg`, `weightComplete`, `volumeM3`, `volumeComplete`, `packageCount`, `remaining` |
| back-office (`frontend/src/modules/tours`), portail fournisseur | « ≥ » devant un total incomplet |

`load` :

```json
{ "weightKg": 20.0, "weightComplete": true, "volumeM3": 0.75, "volumeComplete": true,
  "packageCount": 2, "remaining": { "weightKg": 7.5, "volumeM3": 0.5, "packages": 1 }, "frozen": false }
```

Un total nul est `null` (inconnu), jamais 0. Les listes calculent la page entière
en un nombre fixe de requêtes (`TourLoad::forTours`).

## Limites connues

- Les colonnes ne sont recalculées qu'aux actions listées ci-dessus : modifier la
  mesure d'un colis après planification ne les met pas à jour (le `load` des
  ressources, lui, est calculé à la lecture et peut alors différer).
- Une palette ouverte à l'arrêt (cartons livrés un à un, palette jamais marquée
  livrée) reste entière dans la charge restante.
- Carte mobile : un colis resté chez le chauffeur précédent (garde « stranded »)
  n'est pas dans ce camion et n'y compte pas (seul écart avec les ressources).
  Un colis chargé sur la tournée alors que son service a été replanifié ailleurs
  n'y compte plus : la charge suit les affectations actives.
- Un statut « retourné » hérité d'une tournée précédente, sur un service
  replanifié et pas encore re-préparé, sort le colis de la charge restante.

# Palettes, emplacements et tableau de bord du dépôt

Clarification métier reçue le 2026-11-15 : les colis sont déclarés avant leur arrivée (portail, commandes,
catalogues, intégrations) ; le magasinier retrouve la réception attendue, scanne, constate, met les colis sur
palette, place la palette, prépare, charge. Aucun colis n'est créé par un scan.

## 1. Ce qui existe et ce qui est ajouté

| Besoin | Existant | Ajout |
|---|---|---|
| Emplacements (zone, allée, rack, niveau, code, code-barres, statut, parent) | `stock_locations` | aucun : la structure suffit |
| Placer un colis | `packages.current_stock_location_id`, `StorePackageAtLocation` | historique `depot_movements` |
| Types de groupage | `packages.grouping_type_id` (codes libres par organisation : « LOT », codes clients) | aucun : c'est un attribut du colis déclaré, pas une palette |
| Palette physique | rien (un colis exige une commande : il ne peut pas servir de palette) | `pallets`, `pallet_packages` |
| Historique des placements | audit `package.stored` | `depot_movements` (colis et palettes) |

**Palette ≠ colis.** Une palette est un support physique du dépôt : référence unique, dépôt, emplacement,
contenu. Elle n'a ni commande ni client ; elle porte des colis de plusieurs commandes. Un colis est sur une
palette au plus (`pallet_packages.package_id` unique). Aucune table existante n'est modifiée.

Règles retenues :
- Un colis va sur une palette s'il est au dépôt (reçu, non refusé, non retenu par une anomalie bloquante).
- Le colis d'une palette suit son emplacement : placer la palette met à jour `current_stock_location_id`
  de ses colis (les écrans existants, préparation comprise, montrent donc le bon emplacement).
- Placer directement un colis posé sur une palette est refusé : on le retire d'abord de la palette.
- Mettre un colis sur une autre palette le retire de la première (un seul geste, deux traces).
- La référence est dérivée de l'identifiant créé sur l'appareil (`PAL-` + 8 caractères) : la palette se crée
  et s'étiquette hors ligne, la référence reste unique.
- Poids et volume : somme des colis. Un plafond n'est contrôlé que s'il est réglé
  (`depot.pallets.max_weight_kg`, `max_volume_m3`, vides par défaut) : dépassé, la palette est signalée.

## 2. Tableau de bord : règles de calcul

Trois natures de chiffres, jamais mélangées :
- **État actuel** (au moment du calcul) ;
- **Flux sur la période** (aujourd'hui, hier, 7 derniers jours) ;
- **En attente** (ce qui reste à faire maintenant).

Toutes les valeurs portent sur **un seul dépôt**, servi au compte. Colis, palettes, tournées, réclamations sont
comptés à part ; aucun compteur n'additionne deux natures.

| KPI | Nature | Règle |
|---|---|---|
| Colis attendus | en attente | lignes de réception `expected` des réceptions `expected` du dépôt |
| Réceptions en attente | en attente | réceptions `expected` (rien n'est encore constaté) |
| Réceptions en cours | en attente | réceptions `in_progress` |
| Colis restant à contrôler | en attente | lignes `expected` des réceptions `in_progress` |
| Réceptions terminées | flux | réceptions `closed` ou `partial` dont `closed_at` est dans la période |
| Réceptions avec écarts | flux | parmi elles : `partial`, ou au moins un colis manquant, refusé ou endommagé |
| Colis reçus | flux | lignes `received` non refusées, `checked_at` dans la période |
| Colis refusés | flux | lignes `refused`, `checked_at` dans la période |
| Colis manquants en réception | flux | lignes `missing`, `checked_at` dans la période |
| Colis en stock | état | colis présents au dépôt (même règle que le stock servi à l'appareil) |
| Colis sans emplacement / placés | état | parmi eux, sans / avec `current_stock_location_id` |
| Palettes présentes / sans emplacement | état | palettes actives du dépôt ; sans `stock_location_id` |
| Colis à préparer / préparés | en attente | lignes des tournées à préparer du dépôt, état « à préparer » / « prêt » |
| Colis manquants en préparation | en attente | lignes signalées manquantes sur ces tournées |
| Tournées en préparation | en attente | tournées à préparer sans fin de préparation |
| Préparations terminées (complètes / avec reste) | en attente | fin de préparation enregistrée, tournée pas partie ; reste nul / non nul |
| Chargements en attente / en cours / terminés | en attente | tournées non parties : aucun colis chargé / une partie / tous |
| Départs confirmés | flux | tournées du dépôt dont le départ réel est dans la période |
| Sorties prévues aujourd'hui | en attente | tournées du dépôt datées du jour, non annulées |
| Anomalies ouvertes | état | anomalies de colis non résolues rattachées au dépôt |
| Réclamations ouvertes | état | réclamations non closes des commandes du dépôt |

Calcul côté serveur, en requêtes agrégées (aucune boucle par ligne), mis en cache 60 s par dépôt et période. La
réponse porte l'heure de calcul. Hors ligne, l'appareil montre le dernier tableau reçu **avec son heure**, jamais
comme une valeur en direct.

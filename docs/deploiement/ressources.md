# Déploiement du chantier « Ressources » (R1–R6)

Ce chantier ajoute remorques, équipes et aides-chauffeurs, engins de manutention, capacités, aptitudes,
horaires et indisponibilités, dépôts de rattachement, coûts et historique des caractéristiques. Une partie de
ce qu’il faut en base n’arrive **que par les seeders** : `php artisan migrate` seul laisse les nouveaux écrans
invisibles (aucune permission) et la création d’une remorque, d’une équipe ou d’un engin refusée en 422
(« Le statut « active » n’est pas défini… »).

## 1. Avant de migrer

- Sauvegarder la base (dump complet) : plusieurs migrations modifient des tables existantes (`vehicles`,
  `drivers`, `trailers`) et une migration de rattrapage écrit dans toutes les fiches.
- Mettre l’application en maintenance (`php artisan down`) le temps de la migration et des seeders.

## 2. Ordre des commandes

```bash
php artisan migrate --force
php artisan db:seed --class=PermissionSeeder --force
php artisan db:seed --class=StatusSeeder --force
php artisan db:seed --class=RoleSeeder --force
php artisan optimize:clear
php artisan up
```

Les trois seeders sont **rejouables** : ils n’ajoutent que ce qui manque et ne réécrivent jamais une ligne
existante (libellé, rang, permissions déjà cochées). `ProductionSeeder` les enchaîne dans le bon ordre avec les
autres référentiels de plateforme ; le lancer à la place des trois lignes est équivalent.

L’ordre compte : `RoleSeeder` donne au rôle `admin` les permissions **existantes** ; lancé avant
`PermissionSeeder`, il ne verrait pas les nouvelles.

## 3. Ce que fait `migrate` seul

Tables créées : `trailers`, `tour_trailers`, `teams`, `team_members`, `tour_crew_members`,
`measurement_units`, `resource_capacities`, `qualifications`, `resource_qualifications`,
`handling_equipment`, `tour_handling_equipment`, `service_requirements`, `resource_work_schedules`,
`resource_unavailabilities`, `resource_costs`, `resource_characteristic_versions`,
`tour_resource_snapshots`.

Tables existantes modifiées (ALTER A1–A3, approuvés) :

| Migration | Changement |
|---|---|
| `2026_12_07_100000_add_characteristics_to_vehicles_table` | caractéristiques du véhicule (permis, poids, dimensions, attelage) |
| `2026_12_08_100000_make_driver_provider_optional_and_add_kind` | fournisseur facultatif et `kind` (`driver` / `helper`) sur `drivers` |
| `2026_12_11_100000_add_home_depots_to_resources` | dépôts de départ et de retour sur `drivers`, `vehicles`, `trailers` |

Rattrapages de données, par organisation existante, tous rejouables (`firstOrCreate`) : source de types
`trailer` et `handling_equipment`, unités système (kg, m³, palette, mètre de plancher, heure), hayon élévateur
et six permis, motifs d’indisponibilité.

**Rattrapage des versions** (`2026_12_12_100100_backfill_resource_characteristic_versions`) : une première
version des caractéristiques pour chaque véhicule, remorque et personne existants, datée de la migration (rien
d’antérieur n’est connu). Traitée par paquets, idempotente (une ressource qui a déjà une version est sautée).
Elle doit passer **après** `2026_12_12_100000_create_resource_characteristic_versions_table`, ce que l’ordre
des noms garantit.

## 4. Statuts (`StatusSeeder` → `ResourceStatusSeeder`)

Trois sources de statuts n’existent que par ce seeder, jamais par une migration :

| Source | Codes |
|---|---|
| `trailer` | `active`, `inactive`, `maintenance` |
| `team` | `active`, `inactive` |
| `handling_equipment` | `active`, `inactive`, `maintenance` |

`ResourceStatusSeeder` (appelé par `StatusSeeder`) sème aussi fournisseurs, personnes et véhicules, déjà
présents sur une base existante.

## 5. Permissions (`PermissionSeeder`) et rôles (`RoleSeeder`)

Vingt permissions nouvelles, toutes rangées sous le menu « Ressources » (`PermissionMenuMap`) :

| Module | Permissions |
|---|---|
| Remorques | `trailers.view`, `trailers.create`, `trailers.update`, `trailers.delete` |
| Équipes | `teams.view`, `teams.create`, `teams.update`, `teams.delete` |
| Engins de manutention | `handling_equipment.view`, `handling_equipment.create`, `handling_equipment.update`, `handling_equipment.delete` |
| Référentiels | `measurement_units.manage`, `qualifications.manage` |
| Ressources | `resources.capacities.manage`, `resources.qualifications.grant`, `resources.availability.view`, `resources.availability.manage`, `resources.costs.view`, `resources.costs.manage` |

Écrire une capacité, un horaire, une indisponibilité ou un coût demande aussi le droit de voir le type de
ressource (`drivers.view`, `vehicles.view`, `trailers.view` ou `handling_equipment.view`).

`RoleSeeder` donne toutes les permissions internes au rôle `admin` de chaque organisation ; les rôles des
portails client et fournisseur en restent exclus. **Aucun autre rôle n’est touché** : les rôles métier créés par
les administrateurs (planificateur, exploitation…) doivent recevoir à la main les permissions voulues, depuis
l’écran des rôles.

## 6. Vérifications après déploiement

- Un administrateur voit le menu « Ressources » (remorques, équipes, engins, unités, aptitudes).
- Créer une remorque, une équipe et un engin réussit (pas de 422 sur le statut).
- Une fiche véhicule montre son historique (au moins la version du rattrapage).

## 7. Retour arrière

- Restaurer la sauvegarde est la voie sûre : les nouvelles tables portent des données métier.
- `php artisan migrate:rollback` est possible migration par migration, avec ces limites :
  - `make_driver_provider_optional_and_add_kind` refuse de redescendre tant qu’il existe des
    aides-chauffeurs (ils deviendraient des chauffeurs) : les supprimer d’abord ;
  - les rattrapages de référentiels (types, unités, aptitudes, motifs) ne retirent rien en descente ;
  - les versions de caractéristiques disparaissent avec leur table.
- Les statuts et permissions semés restent en base après un retour arrière du code : sans effet, ils peuvent
  être laissés.

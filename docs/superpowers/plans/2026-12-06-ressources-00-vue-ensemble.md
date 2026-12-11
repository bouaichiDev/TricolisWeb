# Ressources (glossaire §4) — vue d'ensemble des phases R1 à R6

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** donner à Tricolis tout le §4 « Ressources » du glossaire, aujourd'hui absent hors chauffeur et véhicule simples.

**Architecture:** chaque phase est une tranche verticale (migration, modèle, Action auditée, API, permissions, écran web) testable seule.
Les notions transverses (habilitation, capacité, disponibilité, coût, historique) visent une ressource par **morph** (`resource_type`, `resource_id`),
comme `entity_addresses`. Le nouveau module `app/Modules/Resources` porte ce socle commun ; véhicules et remorques restent dans `Fleet`, les personnes dans `Drivers`.

**Tech Stack:** Laravel 13 / PHP 8.3, MySQL 8, Pest 5, React 19 + TypeScript + Vitest 4 (frontend), bcmath pour les décimaux.

**Spec:** `c:\Users\badz_\Desktop\PFE\glossaire-tricolis.md`, §4 (et §5 « Temps de service » pour l'exigence des prestations).

## Constat de départ (vérifié le 2026-12-06, toutes branches git)
- Existe : `drivers` (`provider_id` obligatoire), `vehicles` (immatriculation, `payload_capacity`, `volume_capacity`, `pallet_capacity`), `driver_activities` (temps réels déclarés).
- `tours` n'a qu'**un** `driver_id` et **un** `vehicle_id`.
- La phase 4 avait **exclu** `Skill`, `DriverSkill`, `VehicleSkill`, `DriverAvailability`, `VehicleAvailability` (`docs/backend/phase-4-analysis.md` §18).
- `app/Modules/Planning/TomTom/VehicleParameters.php` lit déjà `gross_weight_kg`, `axle_weight_kg`, `length_m`, `width_m`, `height_m` : ces colonnes n'existent pas encore.
- Le frontend porte « Disponibilités et compétences relèvent d'autres phases » (`frontend/src/modules/drivers/pages/DriverDetailPage.tsx:19`).

## Phases
| Phase | Fichier | Termes du glossaire couverts |
|---|---|---|
| R1 | `2026-12-06-ressources-r1-moyens-de-transport.md` | Véhicule complet, Remorque, Ensemble roulant |
| R2 | `2026-12-06-ressources-r2-equipes-et-aides.md` | Chauffeurs internes, Aides-chauffeurs, Équipe |
| R3 | `2026-12-06-ressources-r3-habilitations-equipements-capacites.md` | Habilitation, Équipement, Hayon, Engin de manutention, Capacité, Niveau et validité |
| R4 | `2026-12-06-ressources-r4-disponibilites.md` | Disponibilité, Indisponibilités exceptionnelles |
| R5 | `2026-12-06-ressources-r5-depots-et-couts.md` | Dépôt de rattachement, Coût d'une ressource |
| R6 | `2026-12-06-ressources-r6-historique.md` | Historique des caractéristiques |

Ordre imposé : R1 → R2 → R3 → R4 → R5 → R6 (R3 vise les remorques de R1 et les aides de R2 ; R4 à R6 consomment le socle de R3).

## Modifications de tables existantes — ACCORD REQUIS AVANT EXÉCUTION
Rien de ce qui suit n'est lancé sans accord explicite (règle du projet). Chaque phase s'arrête sur la tâche concernée tant que l'accord manque.
- **A1 (R1)** `vehicles` : ajout `license_category`, `gross_weight_kg`, `axle_weight_kg`, `length_m`, `width_m`, `height_m`, `floor_length_m`, `coupling_type` (tous nullables).
- **A2 (R2)** `drivers` : `provider_id` devient nullable, l'unicité passe de `(provider_id, code)` à `(organization_id, code)`, ajout `kind` (`driver` par défaut).
- **A3 (R5)** `drivers`, `vehicles`, `trailers` : ajout `start_depot_id`, `end_depot_id` (nullables, FK `depots`).
- `tours` n'est **pas** modifiée : remorques, équipiers et engins passent par des tables de liaison.

## Décisions prises (option recommandée retenue)
1. **Exigence non satisfaite = refus** (422) à l'affectation d'une prestation ou au changement de ressource : le glossaire dit « ne peut être confiée qu'à ».
2. **Aucun horaire de travail saisi = disponible tout le temps** : les ressources existantes ne sont pas bloquées par la mise en production.
3. Une **indisponibilité** posée sur une ressource déjà planifiée est **acceptée** (une panne ne se refuse pas) et renvoie les tournées touchées.
4. Les capacités de base restent dans les colonnes de `vehicles`/`trailers` (unités système `kg`, `m3`, `pallet`, `floor_m`) ; les autres unités vont dans `resource_capacities`.
5. Validité **inclusive** : `valid_from <= date <= valid_to` ; `null` = sans limite. Deux périodes du même élément ne se chevauchent jamais (422).
6. Les coûts sont dans la devise de l'organisation (`organizations.currency_code`) ; une autre devise est refusée.
7. Hors périmètre, à traiter avec leurs sections : jours fériés (§3), contraintes d'accès (§3), agence des ressources (§1), coût dans l'optimiseur (`RouteCost`).

## Global Constraints
- Identifiants ULID `char(26)` (trait `HasUlid`), `organization_id` sur chaque nouvelle table, FK `restrictOnDelete`.
- Pas de `timestamps()` sur les référentiels (comme `vehicles`) ; `created_at`/`created_by` seulement sur les tables datées ou historiques.
- Toute écriture passe par une Action `final readonly` en transaction, avec `WriteAuditLog` (`<entité>.<verbe>`, ex. `trailer.created`).
- API `/api/v1`, champs camelCase, `ApiResponse::ok|created|paginated`, contrôle `requireOrganizationId()` + `authorize()` comme `VehicleController`.
- Chaque nouveau type de ressource a sa constante dans `app/Shared/Database/MorphMap.php`.
- Permissions ajoutées dans `database/seeders/PermissionSeeder.php` et `PermissionMenuMap.php`, et données au rôle administrateur par `RoleSeeder`.
- Nouveaux référentiels de types : ajoutés à `SeedSystemTypes::SOURCES` + migration de rattrapage qui l'exécute pour chaque organisation existante.
- Fichiers de 200 lignes maximum ; découper sinon.
- Messages d'erreur en français, adressés à l'utilisateur, sur le champ concerné (`ValidationException::withMessages`).
- Tests : `vendor\bin\pest tests/Feature/Api/V1/<Module>/<Fichier>.php` (PowerShell) ; la suite complète se lance détachée (voir mémoire projet).
- Frontend : un module par ressource sous `frontend/src/modules/`, calqué sur `vehicles/` ; tests `npx vitest run <fichier>` depuis `frontend/`.

## Review Focus
1. **Ressource d'une autre organisation** passée par `resourceType`/`resourceId` : 404, jamais de lecture ni d'écriture croisée (test dans R3, tâche 1).
2. **Changement de véhicule ou de chauffeur sur une tournée déjà remplie** : exigences revérifiées, refus si une exigence tombe (R3, tâche 5).
3. **Validité qui expire le jour de la tournée** (`valid_to = tour_date`) : encore valable ; le lendemain : refus (R3, tâche 5).
4. **Horaire de nuit qui passe minuit** et fuseau de l'organisation (stockage UTC, saisie en heure locale `Africa/Casablanca`) (R4, tâche 2).
5. **Suppression d'une ressource encore utilisée** (remorque sur une tournée, habilitation attribuée) : refus explicite, pas d'erreur SQL brute (R1, tâche 2 ; R3, tâche 3).

## Branche et livraison
- Branche `feature/resources` depuis la branche d'intégration choisie par l'utilisateur (à confirmer : l'arbre courant `feature/simulation-3d` a des modifications non commitées).
- Un commit par tâche ; jamais de push ni de fusion sans accord.
- Fin de chaque phase : suite Pest du module + `npx vitest run` des modules touchés ; fin de R6 : suite complète détachée.

# Réceptions — correspondance `script.sql` → V2

Source historique : `Desktop/Files/Plan/script.sql` (tables) et `scriptProcFonction.sql` (procédures). Aucune table
legacy n'est recopiée ; chaque champ est rattaché à ce que V2 sait déjà, ou laissé de côté avec sa raison.

## `[dbo].[Reception]` → `receptions`

| Legacy | V2 | Écart |
|---|---|---|
| `ID` (identité) | `id` (ULID) | — |
| `ReceptionNumber` (unique **global**) | `external_number` | unicité **(organisation, client, numéro)** : `IKEA-45879` et `SCHMIDT-45879` coexistent ; l'ancien index global ne pouvait pas l'expliquer |
| `CodeClient` | `customer_id` | référence au client, plus de code libre ; le préfixe affiché est calculé |
| `Etat` (int, défaut -1) | `status` (référentiel `reception`) | codes `expected`, `in_progress`, `partial`, `closed` dans `statuses`, transitions dans `status_transitions` |
| `Date` | `expected_at` / `created_at` | — |
| `Source` (`Import`…) | origine de la commande (`orders.source`) | la réception naît de l'import, sa source est celle de la commande |
| `AgenceID` (défaut 2) | `depot_id` | le dépôt de la commande importée ; plus d'agence par défaut implicite |
| `Chauffeur`, `MatCamion`, `Fournisseur` | — | non repris : à rattacher à un transport entrant si le métier le demande (`BLOCKED_DESIGN_DECISION`) |
| `sysactive` | — | pas de suppression logique ; une réception se clôture |

## `[dbo].[ReceptionPackage]` → `reception_packages`

| Legacy | V2 | Écart |
|---|---|---|
| `IDReception`, `IDPackage` | `reception_id`, `package_id` | lien créé par l'**import**, jamais par le constat ; unique par réception |
| `Scanne` (int) | `presence` + `condition` + `status` | `Scanne` ne disait que « vu » : V2 sépare présence (reçu / manquant) et état (intact / endommagé) |
| `DateReception`, `AuteurAction` | `checked_at`, `checked_by` | auteur = utilisateur, plus un texte libre ; historique dans `audit_logs` |
| `PNumInconnu` | — | un colis inconnu est **refusé** (422), jamais créé ni rattaché ; à traiter comme exception |
| `CodeStoc`, `TempEmeplacement` | phase 3 (`packages.current_stock_location_id`) | le rangement est distinct de la réception |

## Tables non reprises

- `ReceptionInfo` (clé-valeur sans clé primaire) : remplacé par les colonnes typées et l'audit.
- `ReceptionItemsSUP` (réception par article, `OT_ItemID`) : V2 constate par **colis** ; la réception par article n'a
  pas d'équivalent (`BLOCKED_DESIGN_DECISION` si le métier en a besoin).
- `OT_Receptions` (liaison OT ↔ réception) : la liaison passe par la commande des colis liés.

## Procédures historiques et équivalents V2

| Legacy | V2 |
|---|---|
| `Import_addReception`, `Import_addReceptionPackage` | `LinkOrderToReception` dans l'import des commandes (`receptionNumber`) |
| `_AppInDoor_ReceptionerPackage`, `_NewInDoor_Reception_Package_Scan/Save` | `CheckReceptionPackage` (scan, version, conflit 409) |
| `_AppInDoor_CloturerReception`, `_InDoor_ClotureReception`, `_InDoor_ForcerClotureReception` | `CloseReception` (complète ou partielle explicite) |
| `_AppInDoor_AddNew_Reception*`, `_AppInDoor_InsertNewReception`, `_OutDoor_InsertNewReceptionPackage` | **aucun** : le dépôt ne crée ni réception ni lien |
| — | `ReopenReception` (motif audité) |

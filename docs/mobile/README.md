# Application mobile Tricolis — documentation

Conception : `docs/superpowers/specs/2026-10-30-application-mobile-design.md` et `…-phases.md`.

## Phase 0 — réceptions (backend + back-office)

- **Modèle** : `receptions`, `reception_packages`, `depot_users` (tables nouvelles, aucune table existante modifiée) ;
  référentiels `reception` et `reception_package` (`ReceptionStatusSeeder`, rejouable).
- **Création** : uniquement par l'import des commandes, quand la correspondance alimente `receptionNumber` et que la
  commande a un dépôt. Sans numéro ou sans dépôt, aucune réception n'est créée (sans avertissement : le résumé d'import
  n'a pas de canal pour cela). Plusieurs commandes du même client partagent une réception par numéro.
- **Ré-import** : refusé dès qu'un colis de la commande a été constaté (les colis seraient remplacés).
- **Constat** (`receptions.check`) : présence (`received`, `missing`) et état (`intact`, `damaged` — commentaire
  obligatoire) ; un code hors réception est refusé sans dire à qui il appartient ; `expectedVersion` périmée → 409 avec
  l'état serveur ; rejeu identique sans écriture ; photo via `Document`.
- **Clôture** (`receptions.close`) : complète, ou partielle sur demande explicite ; réouverture motivée et auditée.
  **Clôturer n'est pas entrer en stock** : aucun `StockMovement`.
- **Périmètre** : un agent ne voit que les dépôts auxquels le back-office l'a rattaché (`DEPOT_AGENT` : voir et
  constater) ; propriétaire ou `depot_users.manage` : tous les dépôts. Hors périmètre : 404.
- **API** : `GET receptions`, `GET receptions/{id}`, `GET receptions/{id}/packages`, `POST …/packages/check`,
  `POST …/packages/{id}/photos`, `POST receptions/{id}/close|reopen` ; `GET|POST depots/{depot}/users`,
  `DELETE depots/{depot}/users/{id}`.
- **Back-office** : Exploitation → Réceptions (liste, recherche `IKEA-45879`, détail, scan, constat, clôture) ;
  fiche dépôt → Agents du dépôt.
- **Héritage** : `receptions-legacy-mapping.md`.

## Décisions ouvertes

- Transport entrant (chauffeur, camion, fournisseur de la réception legacy) : non modélisé.
- Réception par article (`ReceptionItemsSUP`) : non reprise.
- Avertissement d'import quand une réception ne peut pas être créée (pas de dépôt).

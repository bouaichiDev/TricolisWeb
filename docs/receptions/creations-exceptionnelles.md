# Créations exceptionnelles en réception (écart 4)

Fonctions legacy couvertes : C3 (réception manuelle pour un transport non annoncé), C4 (données du transport
entrant), C8 (colis physique sans fiche), C10 (association d'un colis à une réception ou à une commande).
Voir `docs/mobile/parite-depot-appindoor.md`.

## Règle

Les réceptions IKEA, Schmidt et des autres intégrations, leurs commandes et leurs colis **naissent de l'import**,
avant la confirmation physique au dépôt. Le scan de constat ne crée jamais rien : un code inconnu devient un
signalement (`reception_exceptions`, écart 2).

Une création hors import est l'exception. Elle est :

- **distincte** : trois Actions et trois routes du back-office, jamais l'écran de scan ni l'application mobile ;
- **autorisée** : un droit par geste ;
- **motivée** : motif obligatoire (3 caractères au moins) ;
- **tracée et auditée** : une ligne `exceptional_creations` et un événement d'audit dédié, dans la même transaction.

## Droits

| Droit | Geste | Donné par défaut à |
|---|---|---|
| `receptions.create_exceptional` | Créer une réception (transport non annoncé) | administrateur de l'organisation |
| `packages.create_exceptional` | Créer un colis sans fiche dans une réception | administrateur de l'organisation |
| `packages.link_order_exceptional` | Associer un colis existant à une réception | administrateur de l'organisation |

Ils sont semés par `PermissionSeeder` (section de menu « Opérations ») ; `RoleSeeder` les donne au rôle `admin`
(toutes les permissions internes), pas à l'agent de dépôt. `ProductionSeeder` rejoue les deux. Résoudre en même
temps un colis inconnu signalé exige en plus `receptions.resolve_exceptions`.

## Endpoints (`/api/v1`, en-tête `X-Organization-Id`)

| Méthode et route | Corps | Réponse |
|---|---|---|
| `POST receptions/exceptional` | `customerId`, `depotId`, `externalNumber?`, `expectedAt?`, `reason`, `incomingTransport?` (`truckPlate`, `driverName`, `carrier`) | 201, la réception |
| `POST receptions/{id}/exceptional-packages` | `orderId`, `barcode`, `reason`, `description?`, `reference?`, `weight?`, `receptionExceptionId?` | 201, le lien colis de la réception |
| `POST receptions/{id}/exceptional-links` | `packageBarcode`, `reason`, `orderLineId?`, `quantity?` (requise avec la ligne), `receptionExceptionId?` | 201, le lien colis de la réception |
| `GET receptions/{id}/exceptional-creations` | — | l'historique de la réception (`receptions.view`) |

Une réception hors de l'organisation, ou d'un dépôt que l'utilisateur ne sert pas : 404. Un refus métier : 422.

## Contrôles

**Réception exceptionnelle** (`CreateExceptionalReception`)
- client de l'organisation ; dépôt de l'organisation **servi par l'auteur** (`DepotAccess`) ;
- numéro facultatif : s'il est donné, il doit être libre chez ce client ; sinon `EXC-AAAAMMJJ-n` ;
- elle naît `expected`, vide, comme une réception importée ;
- le transport entrant va dans `exceptional_creations.incoming_transport` (aucun `ALTER` de `receptions`).

**Colis exceptionnel** (`CreateExceptionalPackage`)
- réception ouverte (ni `closed` ni `partial`) ;
- commande **existante** du client de la réception, dont le contenu est encore modifiable (pas de commande
  « à identifier ») ;
- code-barres unique sur toute la plateforme ;
- le colis est attendu dans la réception (`presence = expected`, `status = pending`), les totaux de la commande
  sont recalculés.

**Association exceptionnelle** (`LinkPackageExceptionally`)
- réception ouverte ; colis de la même organisation et du même client ;
- pas déjà dans cette réception, ni attendu dans une autre réception encore ouverte (il s'y constate) ;
- le colis reste dans sa commande (`packages.order_id` inchangé) ; une ligne de cette commande peut lui être
  affectée en plus (`package_order_lines`, dans la limite de la quantité commandée).

**Colis inconnu signalé** (`receptionExceptionId`, colis et association)
- le signalement doit appartenir à la réception, être ouvert ou déjà traité « création exceptionnelle à faire »,
  et n'avoir encore donné lieu à aucune création (index unique) ;
- le code-barres doit être celui signalé ;
- un signalement ouvert est traité par `ResolveReceptionException`, issue `exceptional_creation`, dans la même
  transaction : si la création échoue, il reste ouvert.

## Traçabilité

Table `exceptional_creations` (nouvelle) : `organization_id`, `reception_id`, `kind` (`reception`, `package`,
`package_link`), sujet morph (`subject_type`, `subject_id` : `reception` ou `package`), `reason`,
`incoming_transport`, `details` (code, commande, ligne), `reception_exception_id`, `created_by`, horodatage.

| Audit | Entité | Valeurs |
|---|---|---|
| `reception.created_exceptionally` | la réception | motif, client, dépôt, numéro, transport entrant |
| `package.created_exceptionally` | le colis | motif, réception, code, commande, signalement résolu |
| `package.linked_exceptionally` | le colis | motif, réception, code, commande, ligne et quantité, signalement résolu |
| `reception_exception.resolved` | le signalement | quand la création en résout un |

## Back-office

- Liste des réceptions : « Ajouter une réception exceptionnelle » (droit dédié), avec transport entrant.
- Détail d'une réception : bloc « Créations exceptionnelles » — colis inconnus signalés à traiter (« Créer le
  colis », « Associer l'existant », code repris), « Création exceptionnelle » et « Associer un colis », et
  l'historique. Chaque dialogue rappelle que les imports créent normalement réceptions et colis.

## Limites

- Un ré-import qui remplace le contenu d'une commande supprime ses colis non constatés, dont un colis créé
  exceptionnellement ; la trace `exceptional_creations` et l'audit restent.
- Rien au terminal mobile (la doc de parité prévoit plus tard la seule résolution d'un signalement).

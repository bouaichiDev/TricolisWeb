# Protocole de synchronisation mobile : les opérations

Suite de [sync-protocol.md](sync-protocol.md) : ce que l'appareil envoie, ce que le serveur répond, et la garde du colis. S'il s'écarte du code, c'est un défaut à corriger.

## Envoi — `POST sync/operations`

```json
{
  "protocol": 1,
  "sentAtDevice": "2026-11-01T08:00:00.000Z",
  "operations": [{
    "operationId": "uuid tiré par l'appareil",
    "type": "tour.package.load",
    "target": {"type": "tour", "id": "…"},
    "payload": {},
    "dependsOn": [],
    "waitsFor": [],
    "occurredAtDevice": "2026-11-01T07:42:00+01:00",
    "entityVersion": null
  }]
}
```

Au plus `mobile.sync.max_operations` (200) par lot. La réponse porte `results`, **une entrée par opération, dans l'ordre**.

- Le lot est **traité dans l'ordre reçu**, **une transaction par opération** : l'écriture métier et son entrée au journal
  sont validées ensemble, ou pas du tout. Un lot n'est donc pas atomique : une coupure en plein milieu laisse un début validé.
- Chaque opération revérifie **au moment de son application** : droit, périmètre, statut courant, transition. Elle a pu être
  écrite hors ligne il y a des heures.
- `sentAtDevice` : l'heure de l'appareil à l'envoi, d'où le serveur déduit l'écart de son horloge. Il corrige les heures des
  activités et départage ce qui précède une clôture. Absent : écart inconnu, et l'heure ne lève aucune retenue d'anomalie.
- `occurredAtDevice` : l'heure du geste. Une heure invraisemblable (année fausse, avance de plus d'un jour) est écartée sans
  faire échouer l'opération : l'heure du serveur prend sa place quand il en faut une.
- `entityVersion` : la version vue, là où l'entité en a une ; périmée, c'est un `conflict`.

### Résultats

| `result` | `code` | Sens | Enregistré | L'appareil |
|---|---|---|---|---|
| `accepted` | | appliquée ; `data` (état après), `version` | oui | la retire de sa file |
| `rejected` | `invalid`, `not_found`, `forbidden`, `dependency_failed`, `unknown_type`, `too_old`, `operation_id_taken` | refus **définitif** ; `message`, `errors` | oui (sauf `operation_id_taken`) | la sort de sa file, la montre à traiter |
| `conflict` | `conflict` | le serveur a changé entre-temps ; `current` : son état actuel, jamais d'écrasement | oui | la montre à traiter ; pour réessayer, il émet une **nouvelle** opération |
| `retry` | `server_error`, `reserved`, `dependency_pending`, `held` | **temporaire** ; rien n'est écrit | **non** | la garde, la renverra telle quelle |

**`too_old`** : opération inconnue du journal, plus ancienne que sa durée de conservation : elle a pu être appliquée puis oubliée, elle n'est pas réappliquée ([le journal](sync-protocol.md#le-journal-mobile_operations)).

**Un rejet partiel est normal** : le reste du lot est appliqué. Seul un `retry` retient la suite : tout ce qui le suit répond
`retry` / `held`, sans être appliqué, pour tenir l'ordre de l'appareil.

**Budget de temps.** Passé `mobile.sync.time_budget_seconds` (20 s), le reste du lot répond aussi `retry` / `held` : un lot ne heurte
jamais la limite d'exécution de PHP. Une opération au moins avance à chaque envoi. Quand le lot a avancé et que le reste n'est que
`held`, l'appareil renvoie aussitôt dans le même passage : le lot suivant reprend là où celui-ci s'est arrêté, sans attente ni tentative comptée.

**Refus du lot entier.** Seul un **422** refuse le lot : sa forme est invalide, le renvoyer à l'identique échouerait toujours.

**Preuve, livraison, restitution ou encaissement refusé.** Le journal ne garde pas le contenu d'une opération. Quand un `tour.stop.proof`, un
`tour.package.deliver`, un `tour.package.restitute` ou un `tour.collection.declare` finit `rejected` ou `conflict`, une copie **minimisée** va à l'audit (`mobile_operation.rejected`) :
identifiant et type d'opération, tournée, cible, heure du geste, résultat, et les seuls champs métier de cette preuve (nom du
destinataire compris : c'est la preuve). Des médias, un simple compte : ni empreinte, ni photo, ni signature. L'appareil garde
aussi la sienne.

### Encaissement — `tour.collection.declare`

Le chauffeur déclare ce qu'il a encaissé pour un service de son arrêt. **Une déclaration n'est pas un paiement** : le
back-office la valide ou la refuse (`POST collection-declarations/{id}/validate|reject`). Rien n'est écrit en facture ni en règlement.

```json
{"tourId": "…", "stopId": "…", "orderServiceId": "…", "amount": 40.5, "method": "cash", "reference": null, "currency": "CHF", "photoSha256s": []}
```

- Droit `collections.declare` (rôle `driver`), tournée du chauffeur, service planifié **activement** à cet arrêt, arrêt atteint :
  mêmes contrôles que `tour.service.*`. Heure du geste : `occurredAtDevice` (`declared_at_device`), corrigée de l'écart connu.
- `photoSha256s` (facultatif, 5 au plus) : reçu, chèque, envoyés avant par `sync/media` et rattachés comme les photos
  d'une réclamation (`collection_evidence`). Une photo absente du serveur refuse la déclaration (`invalid`), d'un bloc.
- `amount` > 0, deux décimales au plus (jamais arrondi) ; `method` parmi les moyens de l'organisation (`CollectionMethods`) ; `currency`
  facultatif, mais s'il est envoyé il doit être celui de l'encaissement (et celui-ci celui de la commande) : sinon `invalid`.
- Aucun encaissement prévu sur le service : `not_found`.
- **Au-delà du reste à encaisser** : `conflict`, rien d'écrit, jamais de plafond ; `current.collection` porte l'état du serveur.
- Accepté : `data` est la ligne de l'arrêt (`tourStops`), comme pour `tour.service.*`.
- Rejeu : le journal rend la réponse d'origine ; en plus, `collection_declarations.operation_id` est unique.

Chaque service de `tourStops` porte `collection` : `null`, ou
`{id, expected, currency, beneficiary, reference, declared, validated, remaining, settled, declarations: [{id, amount, method, status, declaredAt}]}`.
`declared` : déclaré, à valider ; `validated` : validé au back-office ; `remaining` = attendu − validé − déclaré, jamais
négatif ; `settled` seulement quand le **validé** couvre l'attendu. Une déclaration faite hors ligne n'est donc jamais
réglée. Les référentiels portent `settings.collection` : `methods` (`[{code, label}]`), `statuses` (codes déclaré, validé,
refusé) et `canDeclare` (le droit du compte).

### Restitution — `tour.package.restitute`

Un colis chargé par un chauffeur peut rester dans son camion alors que la tournée a changé de chauffeur. Cette tournée n'existe plus
pour lui (`not_found` pour livrer, décharger, charger, arriver, prouver, clôturer), mais il doit pouvoir rendre le colis au dépôt.

**`truckRestitutions`** (instantané du périmètre `driver`, compris dans l'empreinte) : une ligne par colis dont le **dernier chargement
audité vient de son compte**, encore dans un état `returnable`, sur une tournée de son organisation dont il n'est plus le chauffeur.
Champs, et seulement ceux-là : `id` et `servicePackageId` (la ligne de service), `packageId`, `barcode`, `tourId`, `tourNumber`, `loadedAt`,
`status`. Ni arrêt, ni adresse, ni client, ni commande, ni autre colis, et aucune ligne `tours`, `tourStops`, `tourPackages` pour cette
tournée. La liste n'a pas de borne de temps : un colis ancien y reste jusqu'à ce qu'il soit restitué, livré, repris par le dépôt, rechargé par
un autre, ou que la tournée revienne au chauffeur. Une tournée annulée qui garde son chauffeur n'y est pas : le déchargement ordinaire reste ouvert.

**L'opération** : `{tourId, servicePackageId | packageBarcode, condition, reason, photoSha256s}`, cible `tour`, mêmes règles d'état, de motif
et de photos qu'un déchargement. La ligne passe `unloaded`, le scan s'inscrit au retour de la tournée, le dépôt confirme par
`depot.return.confirm`, puis la ligne peut être re-préparée et rechargée par le nouveau chauffeur. Audit `order_service_package.unloaded` et
`order_service_package.restituted` (`previousDriverId`, `currentDriverId`, `condition`). La réponse `data` est la ligne de restitution.

| Cas | Résultat |
|---|---|
| Dernier chargement d'un autre compte, rechargé depuis, autre tournée, autre organisation | `rejected` / `not_found` |
| Livré, déjà déchargé ou retourné, ou tournée qui lui est revenue | `conflict`, `current` : la ligne de restitution |
| Compte sans fiche chauffeur | `rejected` / `forbidden` |
| Motif ou média manquant | `rejected` / `invalid` |

L'autorisation vient seule de ce que le serveur a audité : ni `tourId` ni le code-barres n'en tiennent lieu. Un rejet ou un conflit n'écrit rien de
métier ; il laisse la trace minimisée `mobile_operation.rejected`. Une restitution n'ouvre jamais la livraison, un arrêt, une preuve ou une prestation.

### Garde du colis quand la tournée change de chauffeur

Le dernier chargement audité dit qui a le colis, relu par une lecture verrouillante sous le verrou de la ligne.

| Colis `loaded` par le chauffeur précédent | Nouveau chauffeur | Issue |
|---|---|---|
| Même camion (`vehicleId` du chargement égal à celui de la tournée) | son scan `tour.package.load` est le **transfert** : audit `order_service_package.loaded` à son compte, `transferredFromUserId` ; l'ancien ne peut plus restituer | |
| Autre camion, ou camion inconnu | `tour.package.load` et `tour.package.deliver` répondent `conflict` | le précédent restitue, ou le dépôt le reprend par `depot.return.confirm`, même avant le départ : ce colis lui est servi. Puis re-préparation et chargement |

`tourPackages.custody` le dit au nouveau chauffeur : `transfer` (même camion, à scanner), `stranded` (resté chez le précédent), `null` sinon.

**La tournée continue.** Une restitution crée un retour sur une tournée active. Tant que ce retour ne porte que les scans d'un ancien chauffeur (pas de scan du chauffeur courant, ni de déclaration, ni de clôture, tournée non terminale), ou que la tournée n'est pas partie :

- `tourReturns` ne sert au dépôt que les colis déjà scannés et ceux restés chez un chauffeur précédent ;
- `depot.return.confirm` d'un colis `loaded` par le chauffeur courant répond `conflict` : il décharge d'abord ;
- la ligne `tours` du chauffeur courant porte `return: null`, et la clôture ne lui reproche pas `return_not_submitted` s'il n'a plus de colis.

Sur une tournée partie **sans** ce retour, la règle reste : le dépôt voit le camion, et peut confirmer avant le scan du chauffeur.

### `dependsOn` et `waitsFor`

Tous deux citent des opérations précédentes de ce compte, dans ce lot ou un autre.

- `dependsOn` : elles doivent avoir été **acceptées**. Refusée ou en conflit : celle-ci est rejetée `dependency_failed`. Pas encore
  arrivée : `retry` / `dependency_pending`. À utiliser quand le geste n'a pas de sens sans l'autre.
- `waitsFor` : **l'ordre seul**. Elles doivent avoir une réponse enregistrée, quelle qu'elle soit. Une activité suit ainsi la fin de
  la précédente sans se perdre si cette fin est refusée, et sans passer devant si cette fin n'a reçu qu'un `retry`. L'appareil
  n'y cite que des opérations encore en attente chez lui : celle qu'il a abandonnée n'arrivera jamais.

### Accusé de réception

Il n'y a pas de route d'accusé : **la réponse de l'envoi, enregistrée au journal, est l'accusé**. Réponse perdue ? L'appareil
renvoie le même `operationId` et reçoit la réponse d'origine, à l'identique, même si l'état a changé depuis. Il ne purge une
opération qu'après une réponse définitive reçue et enregistrée chez lui.

# Protocole de synchronisation mobile

Document de référence du protocole entre l'application (`mobile/`) et le serveur (`/api/v1/mobile`). En cas d'écart
avec un autre document, celui-ci fait foi ; s'il s'écarte du code, c'est un défaut à corriger.

Trois idées à retenir :

- **L'appareil travaille hors ligne** et envoie des opérations. **Le serveur arbitre** au moment où il les reçoit, sur son
  état courant : ni fusion automatique, ni dernière écriture gagnante.
- **Rien ne se perd sur une réponse douteuse.** Seuls les codes explicites de ce document valent décision. Toute autre
  réponse (proxy, page de maintenance, 5xx, 429…) est une erreur temporaire : l'appareil garde tout et réessaie.
- **Tout se rejoue sans effet.** Une opération a un identifiant ; une liste, un état courant ; une ligne re-servie
  remplace la précédente.

Toutes les routes exigent un jeton mobile (`POST auth/login`), revérifié à chaque requête : compte autorisé, appareil non
révoqué, appartenance active, organisation ouverte, permission mobile.

## Déroulement d'un passage

**D'abord l'envoi, ensuite la réception.** L'envoi rend déjà à l'appareil la réponse de chaque opération ; la réception
qui suit voit donc l'effet de ses propres gestes, au lieu de lui montrer un état que ses opérations vont changer.

1. Médias en attente (`POST sync/media`), pour que les opérations qui les citent les trouvent.
2. Opérations en attente, par lots (`POST sync/operations`).
3. Pour chaque périmètre : téléchargement initial s'il n'y a pas de curseur, sinon changements.

## Périmètres

`scope` vaut `depot:<id>` (un dépôt que le compte sert) ou `driver` (les tournées de sa fiche chauffeur). Le périmètre
est relu côté serveur à chaque requête ; il ne se déduit jamais de ce que l'appareil envoie.

## Téléchargement initial — `GET sync/bootstrap?scope=&after=`

Paginé : l'appareil enchaîne les pages (`after` = `next` de la page précédente) jusqu'à `complete: true`. Pagination par
clé stable, l'identifiant : une ligne ajoutée ou retirée en cours de route ne décale rien, et le delta suivant la rattrape.

| Champ | Sens |
|---|---|
| `protocol`, `schemaVersion`, `serverTime` | versions et heure du serveur |
| `referentials` | statuts, transitions, règles, sur la première page seulement (`null` ensuite) |
| `entities` | les lignes de la page, par type |
| `complete`, `next` | fin du téléchargement, sinon la page suivante |
| `cursor` | **seul celui de la première page sert ensuite** à `changes` : ce qui change pendant le téléchargement est ainsi rattrapé |

- **Dépôt** : pages de réceptions (fenêtre : ouvertes, ou clôturées depuis moins de 7 jours) avec leurs colis, puis pages
  des colis en stock. La première page porte aussi les instantanés : emplacements, tournées à préparer et leurs lignes, retours.
- **Chauffeur** : une seule page, l'instantané complet.

Une fois un téléchargement terminé, l'appareil retire ce que le serveur n'a plus servi (colis supprimés, partis ailleurs),
**sans toucher à ses opérations en attente**.

## Changements — `GET sync/changes?scope=&since=&etag=`

| Champ de la réponse | Sens |
|---|---|
| `upserts` | les lignes, par type ; l'appareil les remplace (voir ci-dessous) |
| `tombstones` | `[{type, id}]` à retirer ; une tombstone d'une ligne inconnue est ignorée |
| `referentials` | les référentiels du moment ; absent si les instantanés n'ont pas changé |
| `etag` | l'empreinte des instantanés de ce périmètre, à renvoyer au passage suivant |
| `snapshotsUnchanged` | `true` si l'empreinte reçue est la bonne ; absent sinon |
| `cursor` | le curseur du passage suivant |

**Deux familles d'entités.**

- Les **deltas** : `receptions`, `receptionPackages`, `packages`. Seules les lignes touchées depuis `since` arrivent. Une
  réception arrive toujours avec la liste complète de ses colis : ceux que l'appareil a en trop sont retirés.
- Les **instantanés** : `tours`, `tourPackages`, `tourStops`, `tourReturns`, `driverActivities`, `stockLocations`, et les
  `referentials`. Ces données n'ont pas d'horodatage : elles sont servies entières, et chaque liste reçue **remplace** celle de
  l'appareil. Ainsi une tournée réaffectée ou annulée disparaît au passage suivant, sans tombstone. Côté chauffeur, tout est
  instantané.

**Empreinte (`etag`).** Opaque pour l'appareil. Si celle qu'il envoie est la bonne, `snapshotsUnchanged: true` et ces listes
**sont omises** : omis ne veut pas dire vide, il garde les siennes. Les deltas, tombstones et le curseur sont servis comme
d'habitude. Sans `etag` (ancien client, ou après un téléchargement initial), tout est servi. L'empreinte porte sur le contenu :
ce qui sort d'une fenêtre de dates, ou un droit retiré, la change. Elle économise le réseau, pas le calcul du serveur.

**Curseur.** Opaque. Il est reculé à l'émission de `mobile.sync.cursor_overlap_seconds` (120 s) : une écriture horodatée
avant d'être validée n'échappe jamais à un passage. Le prix : des lignes re-servies, sans effet, puisque c'est leur état courant
qui remplace celui de l'appareil. Une tombstone re-servie, de même : elle est recalculée sur l'état courant.

**Curseur trop ancien.** Plus vieux que `mobile.sync.max_delta_days` (14 jours) : **410** `{code: 'resync_required'}`, pour ce
périmètre. L'appareil refait le téléchargement initial de ce périmètre, puis retire ce qui n'a plus été servi. Un curseur
illisible répond 422 et se traite de même.

**Colis supprimés.** Un colis supprimé au serveur (lui-même, sa commande, ou le contenu de sa commande remplacé au ré-import)
donne une tombstone `package`, lue dans le journal d'audit. Servie à toute l'organisation : elle ne dit rien d'autre qu'un
identifiant qui n'existe plus.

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
  activités et départage ce qui précède une clôture. Absent : écart inconnu.
- `occurredAtDevice` : l'heure du geste. Une heure invraisemblable (année fausse, avance de plus d'un jour) est écartée sans
  faire échouer l'opération : l'heure du serveur prend sa place quand il en faut une.
- `entityVersion` : la version vue, là où l'entité en a une ; périmée, c'est un `conflict`.

### Résultats

| `result` | `code` | Sens | Enregistré | L'appareil |
|---|---|---|---|---|
| `accepted` | | appliquée ; `data` (état après), `version` | oui | la retire de sa file |
| `rejected` | `invalid`, `not_found`, `forbidden`, `dependency_failed`, `unknown_type`, `operation_id_taken` | refus **définitif** ; `message`, `errors` | oui (sauf `operation_id_taken`) | la sort de sa file, la montre à traiter |
| `conflict` | `conflict` | le serveur a changé entre-temps ; `current` : son état actuel, jamais d'écrasement | oui | la montre à traiter ; pour réessayer, il émet une **nouvelle** opération |
| `retry` | `server_error`, `reserved`, `dependency_pending`, `held` | **temporaire** ; rien n'est écrit | **non** | la garde, la renverra telle quelle |

**Un rejet partiel est normal** : le reste du lot est appliqué. Seul un `retry` retient la suite : tout ce qui le suit répond
`retry` / `held`, sans être appliqué, pour tenir l'ordre de l'appareil.

**Budget de temps.** Passé `mobile.sync.time_budget_seconds` (20 s), le reste du lot répond aussi `retry` / `held` : un lot ne heurte
jamais la limite d'exécution de PHP. Une opération au moins avance à chaque envoi. Quand le lot a avancé et que le reste n'est que
`held`, l'appareil renvoie aussitôt dans le même passage : le lot suivant reprend là où celui-ci s'est arrêté, sans attente ni tentative comptée.

**Refus du lot entier.** Seul un **422** refuse le lot : sa forme est invalide, le renvoyer à l'identique échouerait toujours.

**Preuve ou livraison refusée.** Le journal ne garde pas le contenu d'une opération. Quand un `tour.stop.proof` ou un
`tour.package.deliver` finit `rejected` ou `conflict`, une copie **minimisée** va à l'audit (`mobile_operation.rejected`) :
identifiant et type d'opération, tournée, cible, heure du geste, résultat, et les seuls champs métier de cette preuve (nom du
destinataire compris : c'est la preuve). Des médias, un simple compte : ni empreinte, ni photo, ni signature. L'appareil garde
aussi la sienne.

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

## Médias — `POST sync/media`

Envoi multipart à part : `file`, `sha256`, `operationId`. Image ou PDF, 10 Mo au plus. **Idempotent par empreinte et par compte** :
201 à la création, 200 au renvoi avec le même document. Pas d'envoi par morceaux : une photo se renvoie entière. Un 422 ne refuse que
ce fichier.

L'opération cite ensuite l'empreinte. **Un média absent du serveur rejette l'opération** (`rejected` / `invalid`, définitif) : l'appareil
retient donc une opération tant que ses médias ne sont pas arrivés.

## Débits

Comptés par appareil et par minute, chacun de son côté (`mobile.rate_limits`) : `sync_per_minute` (téléchargement, changements, envoi),
`media_per_minute` (200 photos ne consomment pas le budget de synchronisation), `api_per_minute` (le reste). Un 429 est temporaire.

## Compatibilité de version

`mobile.protocol` est le protocole courant, `mobile.protocol_min` le plus ancien encore servi. L'appareil dit le sien dans `protocol`
(corps, paramètre ou champ de formulaire), sur chaque route, lectures et médias compris ; ne rien dire vaut protocole 1. La vérification
passe sur toutes les routes `sync/*`, **avant** de lire les opérations.

| Protocole de l'appareil | Réponse | L'appareil |
|---|---|---|
| dans la plage | servi | |
| trop ancien | **426** `{code: 'upgrade_required', minProtocol}` | arrête le passage, garde sa file, demande une mise à jour |
| plus récent que le serveur | **400** `{code: 'protocol_unsupported', maxProtocol}` | erreur temporaire, garde sa file |

Pour faire évoluer le protocole : monter `mobile.protocol`, garder l'ancien servi le temps que les appareils se mettent à jour,
puis seulement monter `mobile.protocol_min`.

## Révocation

Un 403 ne vaut révocation **que s'il porte un code explicite** ; sans lui (proxy, pare-feu), c'est une erreur temporaire, et ni jeton
ni données ne sont touchés.

| Réponse | Sens | L'appareil |
|---|---|---|
| 403 `{code: 'access_revoked'}` | appareil révoqué, compte ou appartenance désactivés, organisation fermée, permission mobile retirée, jeton non mobile | revient à la connexion, **garde sa file** |
| 403 `{code: 'scope_revoked'}` | dépôt plus servi, fiche chauffeur déliée, périmètre inconnu | efface le cache de ce périmètre, garde sa file |
| 401 | jeton absent ou expiré | revient à la connexion, garde sa file |

Un droit métier retiré (`tours.prepare`…) ne ferme pas l'accès : l'opération est rejetée `forbidden`, et le droit de préparer manquant vide
les listes de tournées du dépôt. Le 403 d'une route hors synchronisation (étiquette : `packages.store` manquant) ne porte aucun de ces
codes : ce n'est pas une révocation.

## Ce qui est garanti

- **Une opération n'est appliquée qu'une fois**, par identifiant unique au journal, même envoyée deux fois en même temps. Un
  identifiant déjà pris par un autre compte ou une autre organisation répond `operation_id_taken`, sans rien dire de plus.
- **Une réponse définitive ne change plus** : le rejeu rend la réponse enregistrée.
- **Un `retry` n'écrit rien** et ne laisse aucune trace : renvoyer est toujours sûr.
- **L'ordre d'un appareil est tenu** dans et entre les lots (`held`, `dependency_pending`, `waitsFor`). Entre deux appareils, il n'y a
  pas d'ordre : c'est l'état courant qui arbitre.
- **Aucun état n'est écrasé** par un geste décidé sur un état périmé : conflit, avec l'état actuel.
- **Une ligne ou une tombstone re-servies sont sans effet.**

**Ce qui n'est pas garanti.** Un lot n'est pas atomique. L'heure de l'appareil n'est pas une preuve ; au-delà de la tolérance d'horloge,
le serveur retient la sienne. Les arrivées dans le désordre entre appareils ne se réordonnent pas seules : un chargement arrivé avant
la préparation répond `conflict`, et le chauffeur le refait.

## Arrivées dans le désordre

| Ce qui arrive d'abord | Résultat | Ensuite |
|---|---|---|
| Chargement avant la préparation | `conflict` (`current.preparation` : à préparer) | préparation, puis une **nouvelle** opération de chargement, acceptée, même tournée partie |
| Livraison avant le chargement | `conflict` | chargement, puis nouvelle opération de livraison |
| Livraison avant l'arrivée à l'arrêt | `rejected` / `invalid` | arrivée, puis nouvelle opération |
| Confirmation du dépôt avant le déchargement du chauffeur | `accepted`, écart noté | le scan tardif est accepté, l'état ne régresse pas |
| Déchargement ou confirmation d'un colis jamais chargé | `conflict` | rien n'est écrit |
| Préparation à « prêt » d'un colis déclaré manquant au dernier constat de réception | `conflict` | un nouveau constat le corrige, puis nouvelle opération |
| Tournée réaffectée ou annulée pendant la coupure | `rejected` / `not_found`, rien n'est écrit | la tournée quitte l'appareil au passage suivant |
| Droit retiré pendant la coupure | `rejected` / `forbidden` | |
| Colis supprimé au serveur | `rejected` / `not_found` | tombstone au passage suivant |

## Le journal `mobile_operations`

Une ligne par opération enregistrée, gardée pour le rejeu, avec la réponse complète, `data` compris. Il n'est pas purgé : cette durée de
conservation reste à décider. `php artisan tricolis:mobile-sync-report {--days=7}` en tire volumes, taux, délais et échecs par appareil,
sans contenu.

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

**Reprise.** Le jeton `next` est opaque pour l'appareil et ne dépend d'aucun état serveur : le même jeton rend la même suite, d'une
requête, d'une session ou d'un redémarrage à l'autre. Une interruption ou un 429 reprennent donc au jeton suivant. Un jeton illisible,
ou tout jeton sur le périmètre `driver` (une seule page), répond **422** avec `errors.after` : l'appareil repart de la première page.
Une ligne insérée **derrière** le jeton n'arrive pas dans les pages : le delta depuis le curseur de la première page la rattrape.
L'appareil garde son point de reprise dans la transaction de chaque page, et l'abandonne au-delà de 24 h ou sur un 422 ou un 410 : nouveau téléchargement.
Une ligne supprimée en cours de route ne fait rien sauter ; elle quitte l'appareil par sa tombstone ou par le balayage de fin.

| Champ | Sens |
|---|---|
| `protocol`, `schemaVersion`, `serverTime` | versions et heure du serveur |
| `referentials` | statuts, transitions, règles, sur la première page seulement (`null` ensuite) |
| `entities` | les lignes de la page, par type |
| `complete`, `next` | fin du téléchargement, sinon la page suivante |
| `cursor` | **seul celui de la première page sert ensuite** à `changes` : ce qui change pendant le téléchargement est ainsi rattrapé |

- **Dépôt** : pages de réceptions (fenêtre : ouvertes, ou clôturées depuis moins de 7 jours) avec leurs colis, puis pages
  des colis en stock (`mobile.sync.page_size`, 500). Une page de réceptions tient en 4 × `page_size` colis, sans jamais couper une
  réception : elle en porte moins si besoin. La première page porte aussi les instantanés : emplacements, tournées à préparer et leurs
  lignes, retours.
- **Chauffeur** : une seule page, l'instantané complet, dont `truckRestitutions`.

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
- Les **instantanés** : `tours`, `tourPackages`, `tourStops`, `tourReturns`, `driverActivities`, `stockLocations`,
  `truckRestitutions`, et les `referentials`. Ces données n'ont pas d'horodatage : elles sont servies entières, et chaque liste reçue **remplace** celle de
  l'appareil. Ainsi une tournée réaffectée ou annulée disparaît au passage suivant, sans tombstone. Côté chauffeur, tout est
  instantané.

**Empreinte (`etag`).** Opaque pour l'appareil. Si celle qu'il envoie est la bonne, `snapshotsUnchanged: true` et ces listes
**sont omises** : omis ne veut pas dire vide, il garde les siennes. Les deltas, tombstones et le curseur sont servis comme
d'habitude. Sans `etag` (ancien client, ou après un téléchargement initial), tout est servi. L'empreinte porte sur le contenu :
ce qui sort d'une fenêtre de dates, ou un droit retiré, la change. Elle économise le réseau, pas la lecture des instantanés par le
serveur : ces données n'ont pas d'horodatage, seule leur lecture dit si elles ont changé.

**Curseur.** Opaque. Il est reculé à l'émission de `mobile.sync.cursor_overlap_seconds` (120 s) : une écriture horodatée
avant d'être validée n'échappe jamais à un passage. Le prix : des lignes re-servies, sans effet, puisque c'est leur état courant
qui remplace celui de l'appareil. Une tombstone re-servie, de même : elle est recalculée sur l'état courant.

**Curseur trop ancien.** Plus vieux que `mobile.sync.max_delta_days` (3 jours) : **410** `{code: 'resync_required'}`, pour ce
périmètre. L'appareil refait le téléchargement initial de ce périmètre, puis retire ce qui n'a plus été servi. Un curseur
illisible répond 422 et se traite de même.

**Colis supprimés.** Un colis supprimé au serveur (lui-même, sa commande, ou le contenu de sa commande remplacé au ré-import)
donne une tombstone `package`, lue dans le journal d'audit. Servie à toute l'organisation : elle ne dit rien d'autre qu'un
identifiant qui n'existe plus.

## Envoi — `POST sync/operations`

Au plus `mobile.sync.max_operations` (200) par lot, traité dans l'ordre reçu, une transaction par opération. Forme de l'envoi, résultats, `dependsOn`, `waitsFor`, accusé,
restitution et garde du colis : [sync-protocol-operations.md](sync-protocol-operations.md), qui fait foi au même titre que ce document.

## Médias — `POST sync/media`

Envoi multipart à part : `file`, `sha256`, `operationId`. Image ou PDF, 10 Mo au plus. **Idempotent par empreinte et par compte** :
201 à la création, 200 au renvoi avec le même document. Pas d'envoi par morceaux : une photo se renvoie entière. Un 422 ne refuse que
ce fichier.

L'opération cite ensuite l'empreinte. **Un média absent du serveur rejette l'opération** (`rejected` / `invalid`, définitif) : l'appareil
retient donc une opération tant que ses médias ne sont pas arrivés.

## Débits

Comptés par appareil et par minute, chacun de son côté (`mobile.rate_limits`) : `sync_per_minute` (changements, envoi), `bootstrap_per_minute`
(les pages du téléchargement initial : un dépôt de 50 000 colis en demande une centaine, qui ne doivent ni heurter ce plafond ni priver l'envoi),
`media_per_minute` (200 photos ne consomment pas le budget de synchronisation), `api_per_minute` (le reste). Un 429 est temporaire ; le
téléchargement reprend alors au jeton suivant.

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
| Confirmation du dépôt avant le déchargement du chauffeur, tournée partie | `accepted`, écart noté | le scan tardif est accepté, l'état ne régresse pas |
| Confirmation du dépôt d'un colis chargé, tournée pas partie ou retour réduit aux restitutions d'un ancien chauffeur | `conflict` | le chauffeur décharge, puis nouvelle opération ; le colis resté chez un chauffeur précédent, lui, se confirme |
| Chargement en anomalie, heure d'avant son ouverture | `accepted` et note à l'anomalie si `sentAtDevice` est là et que l'heure suit le dernier passage à « prêt » ; sinon `conflict` | un responsable décide. Colis régularisé : toujours `conflict` |
| Déchargement ou confirmation d'un colis jamais chargé | `conflict` | rien n'est écrit |
| Préparation à « prêt » d'un colis déclaré manquant au dernier constat de réception | `conflict` | un nouveau constat le corrige, puis nouvelle opération |
| Tournée réaffectée ou annulée pendant la coupure | `rejected` / `not_found`, rien n'est écrit | la tournée quitte l'appareil au passage suivant ; réaffectée, ses colis encore chargés arrivent dans `truckRestitutions` |
| Droit retiré pendant la coupure | `rejected` / `forbidden` | |
| Colis supprimé au serveur | `rejected` / `not_found` | tombstone au passage suivant |

## Le journal `mobile_operations`

Une ligne par opération enregistrée, gardée pour le rejeu, avec la réponse complète, `data` compris. Durées et exceptions : [retention.md](retention.md).

- **Réduit** après `RETENTION_MOBILE_MINIMIZE_DAYS` (90 jours) : la réponse ne garde que l'accusé (`operationId`, `result`, `code`, `message`, `version`, `data` vide, `minimized: true`). Le rejeu rend cet accusé : le résultat est le même, l'état n'est plus servi.
- **Supprimé** après `RETENTION_MOBILE_DELETE_DAYS` (365 jours), réception et heure d'appareil passées. Le renvoi d'une opération purgée n'est plus reconnu : si son heure, corrigée de `sentAtDevice`, dépasse ce délai, elle répond `rejected` / `too_old` et rien n'est appliqué. **Sans `sentAtDevice`**, son heure ne prouve rien : elle suit le chemin habituel, et rien ne garantit plus l'idempotence ; l'application en envoie toujours un.
- **Dépendance purgée** : le serveur ne distingue pas une opération purgée d'une opération pas encore arrivée. Une opération récente qui la cite répond `retry` / `dependency_pending`, ne s'écrit pas, et retient la suite du lot (`held`) ; une opération elle-même trop ancienne répond `too_old`. Sans effet avec l'application : elle ne cite que des opérations en attente chez elle, dont l'âge finit en `too_old`.
- **Références** (`mobile_operation_references`) : ce que le serveur a résolu dans l'organisation (tournée, service, ligne, colis, réception), lu dans la charge utile à l'enregistrement. La rétention s'y fie plutôt qu'à `target`, que l'appareil choisit ou omet. Elles partent avec la ligne.

`php artisan tricolis:mobile-sync-report {--days=7}` en tire volumes, taux, délais et échecs par appareil, sans contenu.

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

## Phase 1 — fondations, authentification, moteur hors ligne

- **API** (`/api/v1/mobile`, `routes/mobile.php`) : `auth/login|logout`, `auth/me`, `sync/bootstrap`, `sync/changes`,
  `sync/operations` (protocole 1, idempotent par `operationId`), `sync/media` (déduplication sha256).
- **Tables** : `mobile_devices` (appareil, révocable), `mobile_operations` (journal idempotent). Jeton Sanctum à
  capacités `mobile`, `device:<id>`, `org:<id>` ; à chaque requête `mobile.context` revérifie compte, appareil,
  appartenance, organisation et permission (`mobile.depot.access`, `mobile.driver.access`) — refus `403
  access_revoked`.
- **Application** (`mobile/`, Expo SDK 58) : `src/offline` (SQLite, outbox, cache, moteur, transport HTTP, délai de
  reprise 2ⁿ s plafonné à 5 min), `src/auth` (session : jeton en stockage sécurisé, profil en base locale pour démarrer
  hors ligne), `src/sync` (déclenchement : connexion, réseau retrouvé, premier plan, échec), `src/screens`, `src/ui`,
  `src/i18n/fr.ts`. Un accès fermé ou un jeton expiré ramène à la connexion sans toucher à l'outbox ; un autre compte
  ne peut pas se connecter tant que des opérations attendent.
- **Lancer** : `cd mobile && npm install && npx expo run:android` ; `EXPO_PUBLIC_API_URL` (défaut
  `http://10.0.2.2:8000`, l'hôte vu par l'émulateur). Vérifier : `npm run lint && npm run typecheck && npm test`.
- **E2E** : `mobile/e2e/login-and-sync.yaml` (Maestro), exécuté à la phase 10.

## Phase 2 — réceptions au dépôt (application)

- **Opérations** : `reception.package.check` (constat, version vue → conflit si elle a changé),
  `reception.package.photo` (photo envoyée avant par `sync/media`, rattachée par empreinte, même auteur, dépend du
  constat), `reception.close` (`receptions.close`, partielle seulement si demandée, version de la réception).
- **Flux** : changements limités au dépôt demandé, sans tombstone ni mention des autres dépôts ; une réception renvoyée
  porte toujours la liste complète de ses colis ; ce qu'un import écrit est re-daté à sa validation ; les référentiels
  accompagnent chaque page de changements (`settings.receptionWindowDays`).
- **Application** : liste (recherche `IKEA-45879`, `ikea 45879`), détail (progression, douchette ou caméra, fiche de
  constat avec commentaire obligatoire pour un dommage et photo, carte de conflit avec les deux valeurs, clôture). Rien
  n'est confirmé localement : l'écran recouvre l'état serveur des constats en attente.
- **Base locale** : une seule connexion, une seule file (`serialDb`). Médias envoyés avant les opérations ; fichier
  disparu → opération rejetée sur l'appareil ; 20 refus temporaires → abandon visible au journal.
- **E2E** : `mobile/e2e/depot-reception.yaml` (Maestro), exécuté à la phase 10.

## Phase 3 — colis, emplacements et étiquettes au dépôt

- **Flux** : un colis est au dépôt s'il est rangé à un de ses emplacements, ou reçu dans une de ses réceptions encore
  dans la fenêtre sans être rangé ailleurs ; il sort du flux (tombstone `package`) quand sa réception quitte la fenêtre.
  Le téléchargement enchaîne les pages de réceptions puis de colis (`packages:…`). Les emplacements n'ont pas
  d'horodatage : ceux où l'on peut ranger (`mobile.depot.storable_location_statuses`, `active`) sont servis entiers à
  chaque fois, l'appareil remplace sa liste.
- **Opération** `package.store` (`packages.store`, rôle `DEPOT_AGENT`) : colis du dépôt servi, emplacement de ce dépôt
  par identifiant, code-barres ou code ; `packages` n'a pas de version, l'emplacement vu (`expectedLocationId`) arbitre —
  changé entre-temps, conflit. Audit `package.stored` (de → vers).
- **Étiquette** : `GET /api/v1/mobile/packages/{id}/label?format=pdf|zpl&depotId=…` — Code 128 (jeu B) dessiné en PDF
  100 × 150 mm, ou `^BC` en ZPL (champs échappés par `^FH`) ; audit `package.label_printed`. L'application imprime le PDF
  par le service d'impression du système (`expo-print`), en ligne seulement.
- **Application** : recherche (code, référence, commande, client), scan → fiche (commande, réception, emplacement,
  rangement en attente ou en conflit, contenu, réimpression), rangement (emplacement puis colis enchaînés).
- **Relecture de la phase 2** : média refusé → opération rejetée sur l'appareil ; une opération rejetée ou en conflit
  fait rejeter ses dépendantes ; clôture dépendante des constats en attente, conflit de clôture visible ; ligne acceptée
  montrée avant le retour des changements ; version d'un constat enchaîné prévue exactement ; tout conflit se tranche
  depuis le journal ; photo rattachée seulement depuis les médias mobiles du même auteur.
- **E2E** : `mobile/e2e/depot-store.yaml` (Maestro), exécuté à la phase 10.

## Phase 4 — préparation des tournées au dépôt

- **Granularité** : on prépare les colis des services **actifs** d'une tournée (`TourStopService` →
  `OrderServicePackage`), jamais toute la commande. L'état de préparation est la colonne existante
  `order_service_packages.status` ; ses codes viennent du référentiel (`PreparationStatusSeeder` : à préparer, prêt,
  manquant, endommagé — les deux derniers exigent un commentaire). Les codes posés d'un geste (à préparer, prêt) sont
  servis par l'API (`settings.preparation`, configuration `mobile.depot.preparation`).
- **Flux** : tournées du dépôt de la veille au surlendemain (planifiées, confirmées, en cours), servies entières à
  chaque fois avec toutes leurs lignes (les tournées n'ont pas d'horodatage) ; une tournée modifiée pendant une coupure
  arrive à jour. `alsoOn` signale un colis porté par une autre tournée du même dépôt.
- **Opérations** : `tour.package.prepare` (`tours.prepare`, rôle `DEPOT_AGENT` ; état vu `expectedStatus` comme
  arbitre → conflit ; ligne retirée de la tournée → `not_found` ; tournée terminée → `invalid` ; audit
  `order_service_package.prepared`) et `tour.package.photo` (photo d'anomalie, rattachement générique `LinkMobileMedia`).
- **Application** : liste des tournées (chauffeur, véhicule, progression, anomalies), préparation par scan (colis →
  prêt d'un geste ; emplacement → filtre ; colis d'une autre tournée nommé), fiche (manquant, endommagé, commentaire,
  photo), carte de conflit.
- **Relecture de la phase 3** : tombstone d'un colis qui n'est plus au dépôt, dernier rangement montré dans un conflit,
  étiquette refusée sans code-barres imprimable (et auditée seulement une fois produite), ZPL `>` échappé et module
  ajusté, média refusé retenté avant abandon, emplacement trouvé par code-barres d'abord.
- **E2E** : `mobile/e2e/depot-prepare.yaml` (Maestro), exécuté à la phase 10.

## Phase 5 — chargement du camion (chauffeur)

- **Périmètre** : le chauffeur télécharge les tournées dont il est le chauffeur affecté (relu à chaque requête), de la
  veille au lendemain, servies entières ; une tournée réaffectée quitte l'appareil au changement suivant. Être le
  chauffeur affecté est l'autorisation : le rôle chauffeur garde sa seule permission `mobile.driver.access`.
- **Chaîne de possession** : sur la même ligne que la préparation (`order_service_packages.status`) — à préparer → prêt
  (dépôt) → chargé (chauffeur), code `loaded` au référentiel ; chaque transfert est audité (qui, quand, tournée,
  véhicule). La préparation ne pose ni ne modifie un colis chargé.
- **Opérations** : `tour.package.load` (seul un colis prêt se charge ; sinon conflit avec l'état actuel — la
  préparation, faite hors ligne au dépôt, peut arriver après ; déjà chargé → rien) et `tour.depart` (`UpdateTourAction` :
  en cours, `actual_start_at` = heure de l'appareil ; colis non chargés → départ partiel avec motif ; audit
  `tour.departed`).
- **Application** : mes tournées et leur manifeste (chargés / prêts à charger / pas prêts), chargement par scan (déjà
  chargé, pas prêt, autre tournée signalés sans écriture), départ complet ou partiel avec motif, chargement clos ensuite.
- **Relecture de la phase 4** : une opération ne part jamais avant son média, un média refusé ne retient que son
  opération (nouvel essai programmé), un scan n'efface plus une anomalie, une opération ne reconstruit plus toute la
  tournée, `alsoOn` regroupé, fenêtre de dates appliquée aux opérations, tournées servies avec `tours.prepare`
  seulement, refus visibles sur la ligne, photo rattachée de nouveau après un conflit.
- **E2E** : `mobile/e2e/driver-loading.yaml` (Maestro), exécuté à la phase 10.

## Phase 6 — tournée, livraison et preuve de livraison (chauffeur)

- **Arrêts** : servis entiers avec la tournée (adresse, créneau, instructions, contacts limités au nom et au téléphone,
  gestes permis selon le statut). Arrivé / terminé / passé avec motif par `AdvanceTourStop`, sortie
  d'`ExecuteProviderStop` et partagée avec le portail fournisseur ; heures de l'appareil (plausibles).
- **Livraison colis par colis** : chargé → livré, refusé, non livré (motif), à un arrêt atteint ; la même issue ne
  réécrit rien.
- **Services** : statut lu et écrit **uniquement** selon `status_transitions` ; la proposition de cycle de vie
  (planifié → en cours | échec | client absent ; en cours → terminé | échec | client absent) se prépare par
  `php artisan tricolis:service-lifecycle` (aperçu) puis `--apply` après validation ; une issue posée (terminé, échec,
  client absent) ne se modifie plus depuis l'application. Le statut du service est indépendant de la livraison des colis.
- **Prestations chronométrées** (`service_executions`) : début et fin, durée réelle (heures de l'appareil plausibles,
  sinon du serveur), quantités et motif ; chronométrée = durée prévue sur le service commandé ou son type.
- **Preuve de livraison** (`tour.stop.proof` → `CreateProofOfDeliveryAction`) : nom, signature tactile (PNG) ou motif
  d'absence, signataire informé, jusqu'à 5 photos, date et heure de l'appareil ; une preuve par service et par arrêt.
  Images dans le dossier privé de l'application, effacées après l'accusé de l'opération.
- **Départ** : enregistré même si des chargements sont refusés (anomalies auditées : colis non chargés), selon le cycle
  de vie des tournées en base ; une tournée confirmée non planifiée affiche un message et se planifie au back-office
  (`POST tours/{tour}/status`, `tours.update`, menu de statut de la tournée).
- **Cache** : clé `(type, id, scope)` (migration locale 3) — Dépôt et Chauffeur ne se mélangent plus.
- **E2E** : `mobile/e2e/driver-delivery.yaml` (Maestro).

## Phase 7 — prestations et réclamations (chauffeur)

- **Articles d'une prestation** : les lignes de commande allouées aux colis du service (jamais toute la commande).
  Compte rendu article par article à la fin de la prestation (`service_execution_items`, table nouvelle) : réalisé, non
  réalisé, manquant, abîmé, motif exigé dès que tout n'est pas réalisé, total limité à la quantité allouée (au millième),
  un article une seule fois, photos ; article étranger refusé.
- **Durées** : heures de l'appareil gardées ; durée officielle sur l'appareil si ordonnée, pas en avance de plus de
  `clock_skew_minutes` (5) sur le serveur et d'au plus `max_service_minutes` (720), sinon le serveur (`durationSource`).
- **Réclamations** : `Claim` existant par `CreateClaimAction` (commande, service, tournée ; article ou colis dans le
  titre, borné à 255) ; types configurés (`mobile.driver.claim_types`) ; seule une réclamation identique encore ouverte
  (même auteur, service, type, objet et description : double appui) n'est pas doublée ; une réclamation ne retient
  jamais la fin de l'arrêt ; photos rattachées ; statut par défaut à configurer au back-office (comme le portail client).
- **Cycle de vie des services** activé (`tricolis:service-lifecycle --apply`, seeder) ; un statut désactivé depuis le
  téléchargement est refusé.
- **Chiffrement local** des photos et signatures : AES-256-GCM, clé dans le Keychain / Keystore, effacement après accusé.
- **E2E** : `mobile/e2e/driver-service.yaml` (Maestro, phase 10).

## Phase 8 — retours dépôt, pauses et temps de travail

- **Inventaire camion** (`mobile/src/driver/returns`) : à livrer, à retourner, endommagés / exceptions, déchargés à
  confirmer, retournés ; calculé sur l'appareil depuis les lignes en cache et les opérations en attente.
- **Retour en deux temps** (`tour_returns`, `tour_return_lines`, tables nouvelles) : le chauffeur décharge
  (`tour.package.unload` : état, motif, photos) et déclare la fin (`tour.return.submit`, motif si des colis restent, refusé
  avant le départ : heure de départ posée, ou statut en cours ou terminal) ; le dépôt confirme chaque colis (`depot.return.confirm`,
  emplacement facultatif) puis clôture (`depot.return.close`, motif si des colis manquent ; seulement si le chauffeur a
  déclaré la fin et que la tournée est partie, ou si son statut est terminal, `mobile.returns.terminal_tour_statuses`).
  Permission `tours.receive_returns`. Instantané dépôt `tourReturns` : retours commencés à tout âge, tournées parties sans
  retour commencé dans la fenêtre, retours clos dont un colis reste à confirmer.
- **Retour d'une tournée terminée ou ancienne** : le chauffeur y garde le déchargement (`driverReturnTour` : chauffeur,
  organisation, accès), jamais la livraison ; l'instantané la sert avec `returnOnly: true` tant que le retour n'est pas clos.
  Un colis replanifié après chargement reste servi (`replanned: true`, arrêt vide) : il est dans ce camion.
- **Colis non retrouvé** : la clôture crée sa ligne de retour, sans confirmation (`missing`). Hors du stock, confirmable plus
  tard (`afterReconciliation`). Un colis déchargé n'est au stock qu'une fois confirmé. Une tournée terminée ou annulée sans
  retour rend ses colis au stock (portail fournisseur). Une tournée qui a un retour ne se supprime pas.
- **Colis en anomalie** (`app/Modules/PackageAnomalies`, `package_anomalies`, `package_anomaly_notes`, `package_anomaly_adjustments`,
  tables nouvelles ; statuts du référentiel `package_anomaly`, config `package_anomalies`) : types `missing`, `damaged`, `reappeared`.
  Ouverte à la clôture d'un retour (`ReturnAnomalies`, même transaction, idempotente), à la confirmation d'un colis abîmé, ou à la main ;
  une seule non résolue par colis et par type (`unresolved_guard`, index unique). **Elle ne sort jamais le colis du stock comptable.**
  Cycle : `open` → `investigating` (première note) → `found` | `regularized`, avec `regularization_pending` tant qu'une demande de
  correction attend. Toute transition est auditée (`package_anomaly.*`), une étape de suivi ne se publie que si l'organisation l'a
  décrite (`tracking_event_definitions`, source `package_anomaly`).
- **Colis et stock** : aucun lien direct. Colis → `package_order_lines` → `order_lines.catalog_item_id` → `stock_items` du client,
  la chaîne d'`OrderStockPlanner`. Une ligne est `untracked` (hors catalogue, non entreposée), `consumed` (déjà sortie à la confirmation
  de la commande, `ConsumeOrderStock`) ou `tracked` (encore au solde).
- **Régularisation** (après enquête, motif, `packages.regularize_anomalies`) : pour chaque article `tracked`, une demande de correction
  (`StockAdjustmentRequest`, approbation habituelle), aucun mouvement avant l'approbation ; finale quand toutes sont approuvées, un refus
  ramène en enquête avec une note. Rien à corriger : aucun mouvement n'existera, un second retrait compterait deux fois ; c'est une décision
  motivée et auditée, finale. `regularizeEffect` (détail, `RegularizationPreview`) dit avant le geste, par article, `request` ou `final` et sa
  cause (`corrects`, `settled`, `no_balance`, `consumed`, `untracked`). Refus 409 : colis livré (à résoudre « retrouvé »), demande du même colis en attente.
- **Un colis ne se compte qu'une fois** (`RegularizationLedger`, lignes de `package_anomaly_adjustments` : colis, ligne de commande, quantité, `cycle`) :
  l'approuvé se lit sur **toutes** les anomalies du colis, par ligne (plusieurs colis peuvent porter le même article). La confirmation de la commande le
  déduit aussi (`OrderLineStockSettlements`, état de plan `regularized`, `regularizedQuantity`) : `tracked` veut dire « commande pas encore confirmée », et
  son idempotence par mouvement de ligne ne voit pas une correction. Une ligne `consumed` ne dépose toujours aucune demande.
- **Approbation d'une demande née d'une régularisation** (`StockAdjustmentApprovalGuard`, le stock ignore les anomalies) : sa cible est absolue ; si le solde
  a bougé depuis (même périmètre que `displayed_quantity`), 409 « le stock a bougé depuis la demande : rejetez puis régularisez de nouveau », rien n'est écrit. Refuser
  plutôt que recalculer : la demande affichée au valideur et au client dirait une cible, le mouvement en ferait une autre. Colis livré entre-temps : 409 aussi.
  Les demandes ordinaires corrigent toujours vers la quantité constatée. Le valideur lit l'origine sur la fiche (`origin`, jamais au portail).
- **Règlement** (`SettleRegularization` → `RegularizationSettlement`) : **après le commit** de la décision, dans sa propre transaction (3 essais), anomalie
  sous verrou puis lecture fraîche des demandes de la dernière décision : le dernier à valider voit les autres. Une décision annulée ne règle rien ; un
  règlement en échec n'annule pas la décision validée. Rattrapage : `GET /package-anomalies/{id}` règle une anomalie `regularization_pending` dont plus
  aucune demande n'est à trancher. Ordre des verrous aligné (anomalie, puis demande) ; `found` rejoue un interblocage (3 essais). Concurrence réelle non jouée par les tests.
- **Retrouvé** (`packages.manage_anomalies`, ou `depot.return.confirm` qui résout seul) : par `ConfirmReturnedPackage` si la ligne est
  encore attendue au retour, sinon rangement seul (`StorePackageAtLocation`). Une demande en attente est refusée au passage. **Aucun recrédit d'office** : ce
  qu'une correction approuvée a retiré reste retiré, c'est un geste explicite et approuvé. `approvedRegularization` (détail, par article, toutes anomalies du
  colis) donne le montant à corriger ; le dialogue prévient, l'audit le retient (`approvedNotRecredited`), `reappeared` retrouvé compris. L'état constaté reste à
  l'audit (`condition`) quel que soit le chemin ; seule la confirmation du dépôt en tire une anomalie « endommagé ».
- **Réapparu à la main** (fiche d'une anomalie régularisée, `availableActions: reappear`, `POST /package-anomalies` type `reappeared`, `packages.manage_anomalies`) :
  un colis régularisé sans ligne à confirmer n'avait aucun chemin vers `reappeared`. Hors d'un colis régularisé encore retenu : 409. Reprend les liens de la régularisation.
- **Faits du terrain** (`AnomalyFieldNotes`) : un chargement dont l'heure d'appareil, plausible et corrigée de son écart connu, précède l'ouverture de **tout** ce qui retient
  le colis est accepté (il était déjà parti, et cela explique l'anomalie), avec une note ; plus tard ou sans heure : `conflict`. Une issue de livraison arrivant sur un
  colis `missing` ou `reappeared` non résolu ajoute une note. Ces notes n'ouvrent pas l'enquête, ne changent aucun statut, et changent la version. Le message du serveur
  s'affiche sur la ligne en conflit (chauffeur et dépôt) ; une préparation refusée dit l'anomalie, pas « un autre agent ».
- **Stock opérationnel** (`AnomalyStockHold`, lu par `DepotStock`) : `missing` ou `reappeared` non résolu, hors de la vue du dépôt, à la
  main comme au retour ; `found`, de retour ; `regularized`, hors de la vue pour de bon, seule une anomalie `reappeared` retrouvée l'y
  ramène (un colis régularisé confirmé au dépôt n'est jamais refusé, il ouvre `reappeared`). `damaged` reste visible et préparable :
  le dépôt n'est pas bloqué, le responsable le voit (`package_anomalies.blocks_circulation_types`, ajouter `damaged` le retient). Ce qui retient
  refuse la préparation à « prêt » et le chargement (`conflict`) ; signaler reste possible. Les réservations de stock portent sur un article,
  pas sur un colis : rien à refuser.
- **Écran** (`frontend/src/modules/packageAnomalies`, `/package-anomalies`, permission `packages.view_anomalies`) : recherche, filtres
  dans l'URL, fiche séparant stock disponible, anomalie et régularisation, enquête, retours, historique, actions selon `availableActions`
  et les permissions. API : `GET /api/v1/package-anomalies` (`search`, `status`, `type`, `source`, `depotId`, `tourId`, `from`, `to`, `page`,
  `perPage`), `/settings`, `/packages?search=`, `/{id}` (historique, sans `audit.view`), `/{id}/locations` ; `POST /api/v1/package-anomalies`
  {`packageId`, `type`, `reason`}, `/{id}/notes`, `/{id}/found`, `/{id}/regularize` (`version` facultative, 409 si périmée : l'écran relit la fiche). `inAnomaly` et
  `anomaly` sur le détail d'un colis : l'anomalie ouverte, sinon la régularisation qui le retient encore.
- **Chaîne de garde** : codes `unloaded` et `returned` ajoutés au référentiel `order_service_package` (seeder, lus par
  `mobile.returns`). Un colis ne se décharge que du camion où il a été chargé en dernier ; un statut ne régresse jamais ;
  la confirmation du dépôt peut précéder le scan du chauffeur. Écarts audités (`tour.return_reconciled`), jamais effacés. La
  préparation s'arrête au chargement (`mobile.depot.prepare_refused_targets`, `prepare_refused_sources`, servis dans
  `settings.prepare`) ; un colis retourné se re-prépare, et un nouveau cycle sur la même tournée remplace le précédent.
- **Activités** (`driver_activities`, table nouvelle ; `driver.activity.start` / `end`) : service, pause, attente, types et
  rôles servis (`settings.activities`). Heures de l'appareil officielles si ordonnées, sans avance d'horloge et plausibles
  (`max_activity_minutes`, `max_offline_days`), sinon heures serveur ; une durée locale s'affiche « provisoire ». Conduite et
  autres = déduit. Écart d'horloge : `sentAtDevice` au niveau du lot donne `clock_offset_seconds` (au-delà de
  `clock_skew_minutes`), heures officielles = appareil + écart (`device_corrected`). Une heure tombée dans une activité close
  bascule sur l'heure serveur au lieu d'être refusée ; une activité ouverte qui gêne reste refusée.
- **Résumé du jour** : une pause, une attente ou une prestation compte le jour du service qui la contient (service de nuit),
  sinon le jour où elle commence. La règle de pause s'évalue par service (`breakRule` : le dernier du jour ;
  `breakRuleBySession`).
- **Règle de pause** : `mobile.breaks` (45 min après 4 h), servie et en cache ; rappel jamais bloquant. Règle
  opérationnelle provisoire et paramétrable : elle ne vaut pas validation de conformité légale. Compteur remis à zéro par une
  pause close d'au moins 45 min ; pauses plus courtes comptées à part (`shortBreakMinutes` : celles du compteur dans
  `breakRule`, toutes celles du jour dans le résumé) et déduites ; attente comptée comme travail. Une pause encore ouverte,
  même toute la nuit, ne remet rien à zéro et n'est pas courte ; une fois close, une pause anormalement longue remet le compteur
  à zéro comme une autre : l'anomalie alerte, la correction motivée rétablit la vraie durée. Serveur et appareil calculent pareil.
- **Anomalies** (`ActivityAnomaly`, calculée à la lecture, jamais écrite ; `anomaly` sur chaque ligne, `anomalyCount` par jour) :
  `open_overnight`, activité encore ouverte commencée un jour précédent au fuseau de l'organisation (pause et autres types
  exclusifs : une attente oubliée la nuit compte comme du travail et empêche toute pause) ; `long_break`, pause au-delà de
  `mobile.driver.long_break_minutes` (120, `MOBILE_LONG_BREAK_MINUTES`, servi dans `settings.anomalies`), pas l'attente, dont
  la longueur est un fait du terrain. Le service n'est jamais signalé (service de nuit). Une activité passée par le back-office a
  été relue : plus d'anomalie. Rien n'est fermé ni corrigé automatiquement. L'appareil calcule la même chose hors ligne (au jour
  de l'appareil) et l'affiche sans rien bloquer (accueil, ma journée).
- **Back-office** : `GET /api/v1/drivers/{driver}/activities`, `POST` (activité oubliée) et `PATCH /api/v1/driver-activities/{id}`
  (motif, audit, chevauchement et heures à venir refusés), permission `drivers.correct_activities`. Un chauffeur qui a des temps enregistrés ne se supprime
  pas.
- **Écran des temps** (`frontend/src/modules/driverTimes`, `/driver-times`, permission `drivers.view`) : filtres chauffeur,
  fournisseur, tournée, période, type, anomalies (dans l'URL), détail (appareil, officiel, source, résumé du jour, historique), correction
  et ajout motivés (`drivers.correct_activities`). API : `GET /api/v1/driver-activities` (`from`, `to` obligatoires, 31 jours au plus,
  à l'heure officielle de début ; `driverId`, `providerId`, `tourId`, `type`, `anomaly=1`, qui ajoute les activités restées ouvertes
  depuis avant la période, et garde une activité corrigée restée ouverte ; `page`, `perPage`), `GET /api/v1/driver-activities/settings` (types, règle, seuil),
  `GET /api/v1/driver-activities/{id}/history` (permission `drivers.view`, pas `audit.view` : qui contrôle les temps n'ouvre pas
  tout le journal de l'organisation). Les listes de filtres s'arrêtent à 100 lignes, sans recherche asynchrone : l'écran dit quand elles sont tronquées.
- **Clôture de tournée** (`tour.complete` {`tourId`, `reason`, `acknowledgedAnomalies`} → `CompleteDriverTour`, audit
  `tour.completed_by_driver`) : cible `mobile.driver.complete_status`, transition du référentiel (`in_progress → completed`, semée),
  `actual_end_at` = heure de l'appareil corrigée de son écart connu, sinon serveur (absente, en avance, avant le départ). Réservée :
  `retry` ; réaffectée : `not_found` ; déjà terminée : rendue sans rien écrire. **Bloquant** : un arrêt ni terminé, ni passé, ni annulé
  (règle partagée avec le portail, `AdvanceTourStop::openStops`). **Acceptable avec motif** (`mobile.driver.completion`,
  `allow_with_anomalies`, `require_reason`, servis dans `settings.completion`), listé à l'audit (`TourCompletionAnomalies`) : `on_truck`,
  `refused`, `return_not_submitted`, `open_services`, `open_activities`, `missing`. Un type absent de `acknowledgedAnomalies` (récapitulatif
  de l'appareil) est refusé : le chauffeur le lit et recommence, sans liste cette fois. Clôturer ne réconcilie rien et ne change aucun colis ;
  s'il en reste dans le camion, le retour commence (`tour_returns`) : sans cela la tournée terminée les rendrait au stock.
- **Gestes antérieurs à la clôture** (`DriverEventTime`) : livraison, preuve, arrêts, services, prestations et réclamations d'une heure
  d'appareil au plus `actual_end_at` + `clock_skew_minutes` s'appliquent encore, sur la tournée terminée du même chauffeur, à un arrêt fermé
  s'il a été atteint. Postérieurs ou sans heure : `not_found`. Départ et chargement restent refusés, comme une tournée annulée ou réaffectée.
- **Clôture sur l'appareil** (`mobile/src/driver/completion`) : récapitulatif calculé hors ligne, `CompleteTourSheet`, motif si anomalies. Offerte à une tournée partie et
  pas terminée, même servie en retour seul (`in_progress` d'avant la veille). Reste sans issue sur l'appareil : une telle tournée sans colis dans le camion ni retour commencé
  n'est plus servie (`DriverTours::returning`), elle se termine au back-office. Ses arrêts ne sont pas servis non plus en retour seul : un arrêt resté ouvert ne se voit pas au
  récapitulatif, le serveur refuse la clôture et le refus s'affiche ; lui aussi se règle au back-office.
  L'opération `waitsFor` les gestes en attente de la tournée, réclamations exclues : l'ordre sans la cascade (`dependsOn` ferait disparaître la
  clôture derrière un refus sans rapport) ; le serveur juge l'état réel. « Clôture en attente d'envoi » jusqu'à l'accusé, puis « Tournée
  clôturée » et retour seul ; refus affiché, nouvel essai. Une clôture écrite ferme les gestes de l'arrêt.
- **E2E** : `driver-return.yaml`, `depot-return.yaml`, `driver-breaks.yaml`, `driver-complete.yaml` (Maestro, écrits, à lancer en phase 10) ;
  `frontend/e2e/package-anomalies.spec.ts` (Playwright).
- **Synchronisation** : `operations[].waitsFor` (ordre seul : une opération refusée n'emporte pas la suivante, contrairement à
  `dependsOn`) ; `sentAtDevice` au niveau de l'envoi donne l'écart d'horloge de l'appareil (activités, clôture de tournée) ; migration
  locale 4 (`outbox.waits_for`). Après un renvoi une à une, l'envoi s'arrête au premier `retry`.

## Phase 9 — synchronisation avancée, conflits, performance, résilience

Référence du protocole : [sync-protocol.md](sync-protocol.md). Plan et décisions : `docs/superpowers/plans/2026-11-01-application-mobile-phase-9.md`.

- **Arbitrage** : le serveur décide sur son état courant, sans fusion automatique ni CRDT pour des événements de garde. Un lot
  garde l'ordre de l'appareil ; `dependsOn` lie les résultats, `waitsFor` ne tient que l'ordre. La réponse enregistrée de l'envoi vaut accusé.
- **Classes d'échec** : seules les réponses explicites décident (401 en JSON ; 403 `access_revoked` ou `scope_revoked` ; 426 `upgrade_required` ;
  410 `resync_required` ; 422 avec ses `errors` de validation). Tout le reste (proxy, pare-feu, portail, maintenance, 429, 5xx, 400 `protocol_unsupported`) est temporaire :
  rien n'est rejeté ni effacé. Un 426 arrête le passage et garde la file, avec un bandeau à l'accueil et à l'écran de synchronisation.
- **Déclencheurs** : manuel, reconnexion et retour au premier plan immédiats ; après une saisie, 3 s d'attente et 15 s au plus ; minuterie de
  5 min tant que l'application est active ; tâche de fond opportuniste, sans promesse de l'OS ni service de premier plan.
- **Budget de temps du serveur** (`mobile.sync.time_budget_seconds`, 20 s) : au-delà, le reste du lot répond `retry/held`, une opération au moins
  avance à chaque envoi, et l'appareil renvoie aussitôt dans le même passage.
- **Conservation** : opérations accusées purgées après 7 jours, seulement après une réception réussie, par tranches de 1000. Conflits et refus ne
  sont jamais purgés automatiquement. Après 20 refus temporaires une opération passe à l'écart (retentée à l'heure) ; elle n'est abandonnée qu'après
  7 jours et 20 tentatives, avec renvoi possible depuis « À traiter » (`/issues`). À l'écart, elle retient ce qui la suit sur la même cible, pas les autres tournées.
- **Média en échec** : ne retient que l'opération qui l'attend, le reste part et la réception a lieu. Panne réseau : on laisse les médias pour ce passage, sans rien compter. Refus du serveur ou d'un intermédiaire : compté contre
  l'opération, avec les mêmes règles de mise à l'écart ; trois échecs de suite arrêtent les médias du passage. Fichier illisible ou disparu : seule l'opération est rejetée, le fichier reste.
- **Grosse clôture** : `dependsOn` part sans les opérations déjà acceptées. Une réception ou un retour de centaines de colis se clôt donc sans dépasser la limite du serveur. Une panne pendant la découpe d'un lot refusé garde les réponses acquises.
- **Convergence** : un bootstrap complet balaie ce que le serveur ne sert plus (jamais l'outbox ni les médias) ; il se refait sur un 410, et tous les 7 jours après le delta : interrompu, il n'empêche ni les nouveautés ni les autres périmètres
  (`mobile.sync.max_delta_days`). Un colis supprimé arrive aussi par pierre tombale (`DeletedPackages`, d'après l'audit, à l'échelle de l'organisation, ULID seul).
- **Fichiers** : `media.path` reconstruit depuis le répertoire courant (les chemins absolus changent entre deux mises à jour iOS) ; écriture atomique ; orphelins
  balayés après 48 h ; photos ramenées à 2048 px et 10 Mo au plus ; disque plein annoncé clairement, sans rien perdre.
- **Changement de compte** : les preuves et opérations en attente ne sont jamais effacées sans choix explicite ; une connexion s'arrête pour demander de les garder ou de les effacer.
- **Preuve refusée** : `RejectedEvidence` garde à l'audit (`mobile_operation.rejected`) une copie minimisée d'une preuve ou livraison refusée (y compris `dependency_failed`) : champs listés,
  chaînes limitées à 500 caractères, médias seulement comptés, dans la transaction du journal. L'appareil garde aussi la sienne.
- **Charge après le départ** (dépôt hors ligne, préparation reçue en retard) : le scan reste ouvert et le serveur juge à nouveau sur son état courant.
- **Colis manquant à la réception** : refusé à la préparation à « prêt » (`conflict`) tant qu'un constat plus récent ne le corrige pas. Un colis déjà préparé reste chargeable.
- **Empreinte** : `changes` accepte `etag`, et les instantanés sont omis quand rien n'a changé (`snapshotsUnchanged`). Elle économise des octets, pas le calcul du serveur.
  Le bootstrap n'en porte pas : le premier `changes` qui suit sert les instantanés une fois.
- **Diagnostic** : `php artisan tricolis:mobile-sync-report --days=7` (rejets, conflits, débit du journal ; un `retry` n'est jamais journalisé donc n'y figure pas) ; compteurs sur l'écran de synchronisation, sans donnée métier.
- **Index** : `driver_activities (organization_id, started_at)` pour l'écran des temps (1 jour : 873 → 17 ms). Rejetés après mesure, gain dans le bruit : `updated_at` de `reception_packages`, `package_order_lines` et `packages`.
- **Prérequis de déploiement** : l'application embarque de nouveaux modules natifs (`expo-image-manipulator`, `expo-background-task`, `expo-task-manager`) : **nouveau build de développement obligatoire**. Point d'entrée `mobile/index.js` : la tâche de fond se définit avant le routeur.
  Vérifier que gzip est actif (3,9 Mo → 165 Ko sur `changes`). MySQL de production en UTC ou fuseau de connexion posé : sur un fuseau à heure d'été, une heure inexistante fait échouer l'écriture d'un `TIMESTAMP` et l'opération reste en `retry` le temps du trou.
- **Configuration** : `mobile.protocol_min`, `mobile.rate_limits.media_per_minute`, `mobile.sync.max_delta_days`, `mobile.sync.cursor_overlap_seconds`, `mobile.sync.time_budget_seconds`,
  `mobile.sync.id_chunk`, `mobile.rejected_evidence` ; variables `MOBILE_PROTOCOL_MIN`, `MOBILE_MEDIA_RATE_LIMIT`, `MOBILE_SYNC_MAX_DELTA_DAYS`, `MOBILE_SYNC_CURSOR_OVERLAP`, `MOBILE_SYNC_TIME_BUDGET`, `MOBILE_SYNC_ID_CHUNK`.
- **Non vérifié sans appareil** : tâche de fond, redimensionnement réel, `File.move`, espace disque, chiffrement sur Hermes, fluidité des longues listes. Côté serveur : FPM, nginx, réseau réel, appareils concurrents. Parcours Maestro en phase 10.

## Phase 10 — résiduels, décisions, préparation sans appareil

Vérifié pour de vrai sur émulateur Android (API 35), voir `tests-terrain.md`. Référence du protocole : [sync-protocol.md](sync-protocol.md) et [sync-protocol-operations.md](sync-protocol-operations.md). Rétention, UTC et règle de pause : [retention.md](retention.md).

- **Rétention** : `config/retention.php`, `tricolis:mobile-retention [--dry-run]` chaque nuit, `tricolis:retention-hold --by --reason` pour un gel. Journal réduit à 90 j, supprimé à 365 j (refus `too_old` au-delà, seulement si l'écart d'horloge est connu), champs personnels de l'audit anonymisés à 365 j. Durées par défaut, **pas des obligations légales**. Rien de `pending`, `conflict`, `rejected`, ni en enquête n'est purgé. Table `mobile_operation_references` : le gel porte sur ce que le serveur a réellement résolu.
- **UTC** : session MySQL en `+00:00` (`DB_TIMEZONE`), migration de conversion exacte et réversible, `tricolis:db-timezone-check`. Affichage dans le fuseau de l'organisation (`Africa/Casablanca` par défaut) ; les `planned_*` sont des heures murales et les dates pures ne bougent pas.
- **Portail client** : liste blanche ; `reviewComment` reste interne, seul `customerMessage`, écrit pour le client, sort.
- **Colis retrouvé** : réintégration manuelle (`packages.reintegrate_anomalies`), mouvement d'entrée explicite et audité, contraintes en base contre la double entrée et la double régularisation. Refusée (état `covered`) si la commande est déjà confirmée sans sortie pour ces lignes : le solde est déjà juste.
- **Restitution** : instantané `truckRestitutions` et opération `tour.package.restitute` : un colis resté dans le camion après une réaffectation se rend, sans rouvrir la tournée. Garde du colis (`tourPackages.custody`) : même camion, le scan du nouveau chauffeur est un transfert ; autre camion, conflit jusqu'à la restitution.
- **Enquête** : `depot.return.confirm` ne clôt plus une anomalie en cours d'enquête : le fait physique reste (`foundAtDepot`), un responsable décide. Un colis régularisé ne se charge plus, même antidaté.
- **Médias** : le formulaire d'envoi porte un `File` d'`expo-file-system` : le `fetch` d'Expo refuse `{ uri, name, type }`. Reprise différée par fichier (30 s à 1 h), « À traiter » après 5 échecs, jamais supprimés, reprise manuelle. Un échec « réseau » alors que le serveur répond au reste est compté contre le fichier.
- **Téléchargement reprenable** : point de reprise écrit avec chaque page, jamais de retour à la page 1 hors expiration à 24 h ou jeton refusé. 50 000 colis : 106 pages, 62 s côté serveur, union exacte. Curseur retenu : celui de la première page. `max_delta_days` passe à 3 : au-delà, un téléchargement reprenable plutôt qu'un delta de 30 s tout ou rien.
- **`changes`** : dépôt de 9,4 s à 2 à 3 s, chauffeur de 6,4 s à 1 s, index `order_service_packages (status, updated_at)`. L'empreinte économise le réseau, pas la lecture. Reste cher : `DepotReturns`, et un `ANALYZE TABLE` s'impose après un import.
- **Accès** : une appartenance désactivée, un rôle inactif ou une organisation fermée ferment le back-office (`OrganizationUser::open`). Révocation d'appareil au back-office (`/users/mobile-devices`, `mobile_devices.manage`), 5 appareils actifs par compte, débits et quota de médias par compte (`config/mobile_security.php`), purge des médias jamais rattachés après 30 j.
- **Compte invité** : poser son mot de passe ouvre le compte et ses appartenances invitées (`ActivateInvitedAccount`) ; avant cela, un chauffeur créé au back-office ne pouvait se connecter nulle part.
- **Installation** : `ProductionSeeder` complet pour le mobile, `ProvisionMobileRoles` à la naissance d'une organisation, `DemoMobileSeeder` refusé en production, gzip et limites dans `docs/DEPLOYMENT_VPS.md` §3. Déploiement : `down`, `queue:restart`, `schedule:interrupt`, `migrate --isolated=1`, `tricolis:db-timezone-check`, `up`.
- **Build Android sous Windows** : depuis un chemin court (ninja ne passe pas 260 caractères, `subst` ne suffit pas). Émulateur en `-gpu host`. Pour le mode avion : JavaScript embarqué, sinon l'appli dépend de Metro.
- **Parcours Maestro** : validés statiquement (`maestroFlows.test.ts`), saisies en ASCII, jamais exécutés par Maestro. Audit du stockage local : [audit-stockage.md](audit-stockage.md).

## Décisions ouvertes

- Import de fichier en une seule transaction : les réceptions concernées restent verrouillées pendant tout le fichier
  (un constat simultané attend) ; des transactions par commande changeraient la sémantique de l'import.
- Appareil partagé : des opérations en attente d'un compte révoqué bloquent la connexion des autres comptes ; il faut
  une issue côté responsable.
- Index unique des médias mobiles (`documents`) : modification d'une table existante, à valider.
- Rétention des photos déjà rattachées et de `driver_activities` : à décider ; les médias jamais rattachés partent après 30 j. Liste des champs personnels de l'audit à valider.
- Regroupement, reconditionnement, création de colis depuis l'application : aucune action métier existante —
  `BLOCKED_DESIGN_DECISION`.
- Sortie du dépôt (chargement en tournée) : aucun événement ne la dit encore ; un colis rangé reste au dépôt jusqu'à la
  phase chauffeur.
- Impression ZPL directe (Bluetooth) : modèle d'imprimante à confirmer ; le ZPL est servi, l'application imprime le PDF.
- Manifeste de chargement imprimable : aucun module existant ; le manifeste est à l'écran du chauffeur.
- Capacité du véhicule au chargement : aucune donnée de capacité fiable sur les véhicules — non contrôlée.
- Instantanés recalculés à chaque `changes` : l'empreinte évite de les renvoyer, pas de les lire ; 2 à 3 s sur un gros dépôt, 30 s pour un rattrapage de 7 jours, d'où `max_delta_days` à 3.
- Cache de l'appareil : la clé est `(type, id, périmètre)` depuis la migration locale 3, les dépôts ne se mélangent plus. Les champs recopiés (code d'emplacement, numéro de réception,
  client) ne se mettent à jour que quand le colis change, ou au bootstrap complet tous les 7 jours.
- Étiquette : un jeton expiré pendant le téléchargement s'affiche comme une coupure réseau.
- Pause / reprise d'une prestation : aucun workflow ne la prévoit — non implémentée.
- Statut de réclamation par défaut : `open` semé si le référentiel est vide, modifiable à l'écran.
- Règle de pause : configurable, adaptable après validation métier et réglementaire (procédure dans `retention.md`) ; **jamais présentée comme juridiquement validée**.
- Une activité corrigée mais laissée ouverte reste signalée (l'oubli demeure), au filtre `anomaly=1` aussi, tant que personne ne la termine.
- Liste des temps à l'échelle de l'organisation : l'heure officielle se calcule en PHP, chaque lecture parcourt les activités reçues sur la période (index posé en phase 9).
- Clôture de tournée : une fois terminée, le dépôt peut clore le retour sans la déclaration du chauffeur (`terminal_tour_statuses`, règle
  existante) ; un colis encore dans le camion devient alors « non retrouvé ». Un chargement antérieur arrivé après la clôture reste refusé.
- Gestes antérieurs à la clôture, chargement antérieur à une anomalie : une tournée terminée sans heure de fin (back-office) les refuse tous, rien à comparer. Une heure
  plus ancienne que `mobile.driver.max_offline_days` à la réception n'est pas une preuve. **Limite résiduelle** : dans cette fenêtre, sans `sentAtDevice` connu (ancien client),
  une horloge qui retarde peut encore faire passer un geste postérieur pour antérieur ; aucun contrôle côté serveur ne peut le voir.
- Retour d'un article sorti à la confirmation de sa commande : pas de geste dédié, un mouvement d'entrée reste à la main. Un colis réapparu après régularisation passe par la réintégration.
- Demande de correction née d'une régularisation : visible au portail, texte neutre, sans commentaire interne ; les anciens `reviewComment` ne sont ni repris ni affichés. Rien n'empêche la même personne de décider puis d'approuver : contrôle à quatre yeux à trancher avant la production.
- Colis livré alors qu'une anomalie « introuvable » reste ouverte (geste antérieur à la clôture synchronisé après) : une note le dit, l'anomalie
  reste à résoudre à la main, sans confirmation de ligne ; elle ne se régularise plus.
- Colis imbriqués : une anomalie porte sur un colis ; les enfants d'un colis perdu ont chacun leur anomalie et leurs articles.
- Écart d'horloge (`sentAtDevice`) : activités et clôture de tournée ; les exécutions de service gardent leurs règles.

- Preuve refusée sur l'appareil : jamais purgée, gardée jusqu'à une décision ou un effacement consenti au changement de compte.
- Chauffeur réaffecté pendant une coupure : ses livraisons reviennent `not_found`, visibles « À traiter », preuve gardée à l'audit ; ses colis se restituent.
- `lastLoadedOn` lit toutes les lignes en état de retour : les lignes `returned` s'accumulent, à surveiller à long terme.
- Grosse reprise `changes` (18 s sur le portable de mesure) proche du délai de 30 s de l'appareil sur un serveur plus lent. Même délai pour envoyer un lot de 200 opérations sur un réseau très lent : à vérifier sur appareil.
- Base locale SQLite en clair, sauvegardes iCloud de `Documents`, pas de verrouillage de l'application, jeton iOS sans `THIS_DEVICE_ONLY` : à trancher avant une livraison (`audit-stockage.md`). Un appareil révoqué voit un 401 et garde son cache : aucun effacement à distance.
- Transport entrant (chauffeur, camion, fournisseur de la réception legacy) : non modélisé.
- Réception par article (`ReceptionItemsSUP`) : non reprise.
- Avertissement d'import quand une réception ne peut pas être créée (pas de dépôt).

# Application mobile — Phase 8 : Retours dépôt, pauses et temps de travail (chauffeur)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** le chauffeur voit l'inventaire de son camion (à livrer, à retourner, endommagés, déchargés, exceptions),
décharge au retour (scan, état, photos) et déclare la fin du déchargement ; le dépôt confirme physiquement chaque colis
et clôture le retour — rapprochement en deux temps, entre appareils. Le chauffeur déclare sa prise / fin de service,
ses pauses et attentes hors ligne ; la règle « 45 min après 4 h de travail » (configuration serveur, en cache) produit
des rappels non bloquants. Tout hors ligne, sans doublon ni perte, sans confondre durée locale et durée officielle.

**Décisions (mandat d'autonomie de l'utilisateur, 2026-11-01) :**
- Retour en deux temps, nouvelles tables (aucune table existante modifiée) : `tour_returns` (une par tournée : fin du
  déchargement déclarée par le chauffeur, clôture par le dépôt) et `tour_return_lines` (une par ligne de service : scan
  de déchargement — état, motif, photos — puis confirmation physique au dépôt — état, motif, emplacement).
- Chaîne de garde (`order_service_packages.status`) : deux codes ajoutés au référentiel par seeder (données, pas
  schéma) : `unloaded` (« Déchargé, à confirmer ») et `returned` (« Retourné au dépôt ») ; lus par configuration
  (`mobile.returns`), jamais en dur. Se déchargent : `loaded`, `refused`, `not_delivered` (`mobile.returns.returnable`).
  Un colis livré ne se décharge pas (conflit). Un colis déchargé est au dépôt (il n'est plus « dans un camion »).
- Le retour n'est clôturé que par le dépôt ; un colis non retrouvé, un état différent de celui du chauffeur, un colis
  confirmé sans scan du chauffeur sont des **écarts** (audit, servis), jamais effacés. La confirmation du dépôt peut
  arriver avant le scan du chauffeur (réseau) : acceptée, l'écart est signalé ; le scan tardif ne régresse pas l'état.
- Le statut de la tournée n'est pas modifié par le retour (le back-office / le portail fournisseur la terminent) :
  décision ouverte « terminer la tournée depuis le mobile ».
- Activités du chauffeur : nouvelle table `driver_activities` (types configurés `mobile.driver.activities` : `work`
  prise/fin de service, `break` pause, `waiting` attente) ; clé client (`activityId`, UUID) unique par chauffeur :
  rejeu idempotent. Une seule activité ouverte par type ; pause et attente exclusives ; chevauchement refusé ; heures
  de l'appareil officielles seulement si ordonnées, pas en avance (`clock_skew_minutes`) et plausibles
  (`max_activity_minutes`) — sinon heures serveur, source servie. Service = exécutions existantes ; conduite et autres =
  travail − pauses − attentes − services (déduit, libellé comme tel).
- Règle de pause : `mobile.breaks` (240 / 45), servie et en cache ; rappel non bloquant calculé sur l'appareil ; un
  changement de règle s'applique à la prochaine synchronisation. Elle ne remplace pas les obligations légales.
- Corrections : API back-office (liste par chauffeur et période, correction motivée et auditée, chevauchement refusé),
  permission `drivers.correct_activities` ; écran back-office : décision ouverte si non livré.

### Task 1 : Retour — déchargement chauffeur (serveur)
Migrations `tour_returns`, `tour_return_lines` ; modèles ; morph map ; seeder des statuts ; configuration ;
`UnloadServicePackage` ; handlers `tour.package.unload` (photos `return_photo`) et `tour.return.submit` (motif si des
colis restent dans le camion) ; `DepotStock` voit revenir un colis dont la ligne change ; tournée servie avec son
retour. Tests : déchargement, rejeu, colis livré, colis d'une autre tournée, photo différée, fin avec reste sans motif.

### Task 2 : Retour — confirmation et clôture au dépôt (serveur)
Permission `tours.receive_returns` ; instantané dépôt `tourReturns` (+ lignes) ; handlers `depot.return.confirm`
(état, motif, emplacement facultatif) et `depot.return.close` (motif si colis non retrouvés ; écarts audités).
Tests : ordre inversé entre appareils, écart d'état, colis non retrouvé, dépôt non servi, rejeu.

### Task 3 : Activités du chauffeur (serveur)
Migration `driver_activities` ; modèle (source officielle) ; handlers `driver.activity.start` / `driver.activity.end` ;
instantané chauffeur `driverActivities` (2 jours) ; référentiels (types d'activité) ; API back-office de correction.
Tests : pause sans fin, chevauchement, horloge erronée, rejeu, plusieurs jours, changement de règle, isolation.

### Task 4 : Inventaire camion et retour (mobile, chauffeur)
Écran inventaire par tournée, scan de déchargement (état, motif, photo), fin du déchargement ; overlay hors ligne.

### Task 5 : Pauses et temps (mobile, chauffeur)
Prise / fin de service, pause, attente ; rappel non bloquant ; résumé du jour (local « en attente d'envoi » vs officiel).

### Task 6 : Retours au dépôt (mobile, dépôt)
Liste des retours, scan de confirmation (état, emplacement), clôture avec écarts.

### Task 7 : Vérification et commit
Revue indépendante ; Pint, Pest complet, Vitest, mobile, Playwright ; UML, README ; commit `feat(mobile): phase 8 —
retours, pauses et temps de travail`.

# Application mobile Tricolis — découpage par phase

Conception : `2026-10-30-application-mobile-design.md`. Chaque phase : plan → TDD → suites complètes → commit sur
`feature/mobile-app` → relecture indépendante → correctifs dans la phase suivante.

| Phase | Livré | Hors périmètre |
|---|---|---|
| 0 — Réceptions (backend + back-office) | tables `receptions`, `reception_packages`, `depot_users` ; statuts ; import avec `receptionNumber` ; Actions : constater (présence, état, motif, photo), clôturer (complète/partielle), rouvrir, corriger ; API back-office et pages React (liste, détail, progression, recherche, constat, clôture) ; matrice `script.sql` → V2 | entrée en stock automatique (une réception n'est pas une entrée en stock) |
| 1 — Fondations mobile | app Expo, auth mobile + appareils, `mobile.context`, `mobile_operations`, protocole bootstrap/changes/operations/media, SQLite + migrations, outbox, moteur de sync, design system, i18n FR, écran sync/journal ; activation chauffeur par invitation | écrans métier |
| 2 — Dépôt : réceptions | liste/détail/scan, constat hors ligne, conflit multi-agents, photos, clôture | création de colis |
| 3 — Dépôt : colis, étiquettes, emplacements | consultation colis (contenu, emplacement), rangement (emplacement via `current_stock_location_id` par Action dédiée), réimpression d'étiquette (ZPL/PDF générés serveur, impression via partage système ou file d'attente) | regroupement/reconditionnement (aucune Action existante → `BLOCKED_DESIGN_DECISION`) |
| 4 — Dépôt : préparation | tournées du dépôt, colis par `TourStopService` acquis → `OrderServicePackage`, scan emplacement + colis, prêt/anomalie, multi-agents | replanification |
| 5 — Chauffeur : chargement | tournées du chauffeur, scan de chargement (colis préparé de la tournée), manifeste, chaîne de possession, départ | — |
| 6 — Chauffeur : livraison, POD | arrêts, arrivée/départ, livraison complète/partielle/refus, scan des colis livrés, signature tactile, photos, POD lié au service et à l'arrêt | navigation intégrée (lien vers l'app de cartes) |
| 7 — Chauffeur : prestations, réclamations | `service_executions` début/fin par prestation, quantités, motifs, photos ; réclamations via `Claim` | — |
| 8 — Chauffeur : retours, pauses | inventaire camion, retour au dépôt en deux temps (chauffeur déclare, dépôt confirme), pauses `TourPeriod` + alerte configurable | calcul légal du temps de travail |
| 9 — Sync avancée | rejet partiel, dépendances, révocation de périmètre, médias repris, mesures (stockage, durée, échecs), tests de charge (1000 scans, 200 photos, 8 h hors ligne) | — |
| 10 — Sécurité, E2E, GO/NO-GO | matrice des routes mobile, IDOR croisé, chiffrement/rétention locale, parcours E2E dépôt et chauffeur (deux appareils hors ligne + réaffectation), CI mobile, documentation, `MOBILE_NOT_READY_FOR_PRODUCTION` sauf preuve contraire | déploiement, publication store |

## Règles transverses

- Écritures uniquement via Actions métier ; jamais un identifiant client comme preuve d'autorisation.
- Aucune création de réception, commande ou colis depuis le mobile.
- Statuts, motifs, transitions, règles : servis par l'API, mis en cache, jamais en dur.
- Une action locale est « en attente » jusqu'à l'accusé serveur ; aucun écrasement silencieux.
- Fichiers ≤ 200 lignes ; rapports en français ; pas de push, PR ni déploiement sans demande.

## Décisions encore ouvertes (consignées, non bloquantes pour démarrer)

- Regroupement / reconditionnement / création exceptionnelle de colis : aucune Action existante.
- Modèle d'imprimante d'étiquettes (Zebra ZPL Bluetooth ou impression PDF) : à confirmer avec le terrain.
- Règle de pause : 45 min après 4 h, paramétrable, à valider au regard du droit applicable.
- Rétention des photos, signatures et données locales : `BLOCKED_COMPLIANCE_DECISION`.
- iOS : aucun appareil ni simulateur disponible ; vérification Android uniquement.

# Application mobile — résiduels de la phase 9, décisions restantes, Phase 10

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** lever les limites résiduelles de la phase 9, appliquer les décisions du 2026-11-03, préparer tout ce qui se vérifie sans appareil.

**Décisions (mandat du 2026-11-03) :**
- Règle de pause configurable, adaptable après validation métier et réglementaire, jamais présentée comme juridiquement validée.
- Rétention configurable avec des durées par défaut documentées, jamais présentées comme des obligations légales. Rien de non synchronisé, en
  conflit ou nécessaire à une enquête n'est purgé. Nettoyage traçable, testé, audit indispensable conservé.
- UTC pour le serveur et l'API ; affichage dans le fuseau de l'organisation (`Africa/Casablanca` par défaut). Aucune donnée historique détruite.
- Portail client : seulement ce qui concerne le client ; ni commentaire interne, ni audit, ni donnée réservée au personnel.
- Colis retrouvé : réintégration manuelle, mouvement de stock explicite et audité, sans double régularisation ni double entrée.

## Constat UTC (mesuré le 2026-11-03, lecture seule, base de dev)
La session MySQL est en `SYSTEM` (« Maroc ») et l'application écrit de l'UTC. Le décalage de ce fuseau vaut 3600 s du 22 mars à fin octobre 2026 et 0 sinon.
Sur 47 027 valeurs de 167 colonnes `TIMESTAMP`, **46 701 reculeraient d'une heure** si la session passait simplement à `+00:00`. Les 55 colonnes `DATETIME` ne bougent pas.
Les tables de fuseaux MySQL ne sont pas chargées : `CONVERT_TZ` à fuseau nommé rend NULL.

## Contrat : restitution (serveur et application)
Un colis chargé par un chauffeur peut rester dans son camion alors que la tournée est réaffectée ou lui échappe.
- **Instantané du périmètre chauffeur `truckRestitutions`** (type de cache `truckRestitution`, `snapshot: true`, compris dans l'empreinte) : une ligne par colis dont le **dernier
  chargement audité vient de ce chauffeur**, encore dans un état `returnable`, sur une tournée dont il n'est plus le chauffeur. Champs **seulement** : `id` (service package),
  `servicePackageId`, `packageId`, `barcode`, `tourId`, `tourNumber`, `loadedAt`, `status`. Ni arrêts, ni adresse, ni client, ni commande, ni autre colis de la tournée.
- **Opération `tour.package.restitute`** : `{tourId, servicePackageId|packageBarcode, condition, reason, photoSha256s}`, cible `tour`. Le serveur revérifie tout (`ReturnCodes` pour l'état et le
  motif). La ligne passe `unloaded` comme un déchargement, le dépôt la confirme par `depot.return.confirm`. Audit `order_service_package.restituted` : ancien chauffeur, chauffeur courant de la tournée, état.
- **Refus** : pas son chargement, colis rechargé par un autre, livré ou déjà retourné : `conflict` ou `not_found`, rien d'écrit. N'autorise **jamais** livraison, arrêt, preuve ou prestation.
- L'accès à l'ancienne tournée reste fermé : aucune ligne `tours`, `tourStops` ni `tourPackages` n'est servie pour elle.

## Contrat : téléchargement initial reprenable
- **Serveur** : `bootstrap?after=<jeton>` en pagination stable par clé (`id`), sans décalage. Un jeton reste valide d'une requête à l'autre, ne dépend d'aucun état serveur, et une ligne insérée ou supprimée entre deux
  pages ne fait ni sauter ni répéter une autre ligne. Jeton illisible : 422 de validation (`errors`).
- **Appareil** : point de reprise durable dans la transaction de chaque page (génération, prochain jeton, curseur de la première page, date de début). Une interruption, un redémarrage ou un 429 reprennent au jeton suivant,
  sans repartir de la page 1. Reprise abandonnée au-delà de 24 h ou sur un 422/410 : nouveau téléchargement. Le balayage n'a lieu qu'à la dernière page. Le curseur retenu est celui de la **première** page : rien de ce qui est
  arrivé pendant le téléchargement n'est perdu. Le delta continue pendant un retéléchargement périodique.

## Contrat : rétention côté appareil
`settings.retention` servi dans les référentiels : `acceptedDays` (7), `resolvedFilesDays` (30). Absent : valeurs par défaut de l'application.
Jamais purgés : `pending`, `conflict`, `rejected`. Purgés : opérations `accepted` après `acceptedDays` et les fichiers d'une opération `resolved` après `resolvedFilesDays`, avec un compteur de diagnostic.

## Tâches
- **T1, serveur, résiduels** : restitution ; pagination stable et mesure 30 000 à 50 000 colis avec reprise ; analyse et réduction de `changes` (6 s).
- **T2, serveur et web, décisions** : rétention ; bascule UTC ; affichage par fuseau ; portail ; réintégration ; règle de pause.
- **T3, application** : restitution ; médias avec reprise différée, « À traiter », reprise manuelle ; téléchargement reprenable ; rétention locale ; fuseau.
- **T4, Phase 10 sans appareil** : migrations et seeders de production, gzip et serveur, données de démo mobile, parcours Maestro et validation statique, scénarios terrain, permissions Android et iOS, chiffrement, stockage.
- **T5, relecture et vérifications** : audit de sécurité indépendant, relecture indépendante, Pint, Pest, Vitest, Jest, Playwright, lint, typage, commits locaux.
- **T6, appareil** : émulateur si fiable, sinon build de développement et commandes d'installation. Aucun résultat d'appareil n'est déclaré sans exécution réelle.

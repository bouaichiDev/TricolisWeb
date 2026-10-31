# Application mobile — Phase 7 : Prestations et réclamations (chauffeur)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** pour chaque prestation d'un `OrderService` (montage, déballage, tout service configuré en base), le chauffeur
démarre et termine (déjà en phase 6), puis rend compte **article par article** — quantités réalisées, non réalisées,
manquantes, abîmées, motif — avec photos ; il déclare une réclamation liée à la commande, au service, à la tournée, et à
l'article ou au colis concerné. Tout hors ligne, sans doublon ni perte.

**Décisions (autorisation de l'utilisateur, 2026-11-01) :**
- Articles d'une prestation = lignes de commande allouées aux colis du service (`OrderServicePackage` → `Package` →
  `PackageOrderLine` → `OrderLine`) : la granularité réelle, jamais toute la commande.
- Résultat par article : nouvelle table `service_execution_items` (aucune table existante modifiée) — une ligne par
  exécution et par ligne de commande, enregistrée à la fin de la prestation ; un article hors de la prestation est
  refusé (« article étranger ») ; motif exigé dès qu'une quantité n'est pas réalisée.
- Durées : temps de l'appareil gardé, durée officielle = heures de l'appareil si plausibles et ordonnées, sinon heures du
  serveur ; la source est servie (`durationSource`).
- Réclamations : `Claim` existant via `CreateClaimAction` (relations réelles : commande, service, tournée) ; article ou
  colis cités dans la description et l'audit ; types proposés par configuration (`mobile.driver.claim_types`, servis à
  l'application) ; doublon (même service, même type, même objet, encore ouverte, même auteur) → la réclamation existante,
  pas une seconde ; photos rattachées à la réclamation.
- Issue de service dont le statut a été désactivé depuis le téléchargement → refusée.
- Pause / reprise : le workflow n'en prévoit pas — non implémenté (décision ouverte).

### Task 1 : Articles et résultats par article (serveur)
Migration + modèle `ServiceExecutionItem`, `StopRows` (articles, résultats, `durationSource`), `ExecuteService::end`
(articles, photos), statut inactif refusé ; tests `ServiceItemsOperationTest`.

### Task 2 : Réclamations (serveur)
`Handlers/ClaimHandler.php` (`tour.claim.create`), configuration, référentiels ; tests `ClaimOperationTest` (doublon,
article étranger, tournée d'un autre chauffeur, photo différée, rejeu).

### Task 3 : Écrans
`ExecutionSheet` (quantités par article, motif, photos), `ClaimSheet` ; overlay et commandes ; tests logique et RNTL.

### Task 4 : Vérification et commit
Revue indépendante ; Pint, Pest complet, Vitest, mobile, Playwright ; commit `feat(mobile): phase 7 — prestations et
réclamations`.

# Application mobile — Phase 6 : Tournée, livraison et preuve de livraison (chauffeur)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** en tournée, le chauffeur voit ses arrêts ordonnés (adresse, contacts utiles, créneau, instructions, colis,
services), déclare arrivée et départ, livre colis par colis (livré, refusé, non livré avec motif), clôt chaque service
(effectué, échec, client absent) et saisit la preuve (nom, signature tactile ou motif d'absence de signature, photo,
information du signataire) — hors ligne compris, sans jamais afficher « livré » avant l'accusé du serveur.

**Architecture (réutilisation, aucune table) :**
- Arrêts : la logique d'avancement d'un arrêt (`pending → arrived → completed`, `skipped` avec motif, rejeu sans écriture)
  sort d'`ExecuteProviderStop` dans une Action du module Tours (`AdvanceTourStop`), que le portail fournisseur et
  l'application appellent chacun avec leur périmètre ; heures = celles de l'appareil pour le mobile.
- Colis : la chaîne de possession continue sur `order_service_packages.status` — chargé → `delivered` (Livré),
  `refused` (Refusé, motif), `not_delivered` (Non livré, motif) ; codes au référentiel, configurés côté mobile.
  Seul un colis chargé se livre ; sinon conflit.
- Service : son statut passe par la machine à états en base (`StatusMachine`, source `order_service`) vers une issue
  proposée au chauffeur (configuration `mobile.driver.service_outcomes`, codes du référentiel) ; transition non permise →
  `invalid`.
- Preuve : `CreateProofOfDeliveryAction` existante, une preuve par service et par arrêt ; signature et photo sont des
  médias mobiles (`sync/media`, PNG) rattachés par `LinkMobileMedia` ; sans signature, un motif est exigé ; l'information
  du signataire est un booléen tracé dans l'audit. La signature est une preuve de réception, pas de livraison de tout :
  la preuve porte la liste des colis effectivement livrés.
- Images locales : dans le dossier privé de l'application, effacées après l'accusé de l'opération qui les cite.

**Hors périmètre :** chiffrement applicatif des images au repos (stockage privé du système uniquement → décision
ouverte) ; navigation GPS continue (lien vers l'application de navigation du téléphone seulement) ; événements de
suivi client autres que ceux déjà produits par les statuts.

---

### Task 1: Arrêts, contacts et créneaux dans le flux du chauffeur ; avancer un arrêt
`AdvanceTourStop` (+ `ExecuteProviderStop` qui l'appelle), `TourRows` (arrêts), `DriverTours` (clé `tourStops`),
`Handlers/StopHandler.php` (`tour.stop.arrive`, `tour.stop.complete`, `tour.stop.skip`) ; tests
`tests/Feature/Mobile/Driver/{DriverStopsFeedTest, StopOperationTest}.php` + suite du portail fournisseur inchangée.

### Task 2: Livrer un colis, clore un service
`Tours/Actions/DeliverServicePackage.php`, `Tours/Actions/CloseOrderService.php` (via `StatusMachine`),
`Handlers/{DeliverHandler, CloseServiceHandler}.php` (`tour.package.deliver`, `tour.service.close`), codes au
référentiel, configuration ; tests `DeliverOperationTest`, `CloseServiceOperationTest` (livré deux fois, colis non
chargé, autre tournée, transition refusée, rejeu).

### Task 3: Preuve de livraison
`Handlers/ProofHandler.php` (`tour.stop.proof`) → `CreateProofOfDeliveryAction` ; tests `ProofOperationTest`
(signature et photo d'un autre compte refusées, sans signature → motif exigé, deuxième preuve du service refusée,
arrêt non atteint refusé, rejeu).

### Task 4: Écrans du chauffeur en tournée
`mobile/src/driver/delivery/*`, écrans `TourStopsScreen`, `StopScreen`, `SignaturePad` (react-native-svg +
react-native-view-shot → PNG), `ProofSheet`, routes ; purge des images après accusé ; tests logique et RNTL.

### Task 5: Vérification et commit
Correctifs de la relecture de la phase 5 ; Maestro `driver-delivery.yaml` ; Pint, Pest complet détaché, Vitest,
mobile, Playwright après re-semis, registre, commit `feat(mobile): phase 6 — livraison et preuve de livraison`.

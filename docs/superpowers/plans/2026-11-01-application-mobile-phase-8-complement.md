# Application mobile — Phase 8, complément : anomalies, colis introuvables, temps, clôture de tournée

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** lever les décisions ouvertes de la phase 8 (validées par l'utilisateur le 2026-11-01).

**Décisions :**
- Règle de pause conservée **provisoirement** et paramétrable : 45 min après 4 h ; compteur remis à zéro par une pause
  complète d'au moins 45 min ; pauses plus courtes comptées à part et déduites ; attente comptée comme travail. Jamais
  présentée comme une conformité juridique validée.
- Une pause anormalement longue ou restée ouverte la nuit déclenche une **alerte**, jamais une correction automatique :
  seul un responsable corrige, avec motif et audit.
- Un colis introuvable ne sort **jamais automatiquement** du stock comptable. On distingue le stock disponible, les
  anomalies et les mouvements de régularisation (modules Stock, Package, Tracking, Audit réutilisés).
- Le chauffeur peut terminer sa tournée : transitions lues en base, récapitulatif avant confirmation, clôture avec
  anomalies seulement si les règles l'autorisent, opération hors ligne idempotente, jamais confirmée avant l'accusé du
  serveur ; les événements légitimes antérieurs à la clôture restent synchronisables.
- Index `order_service_packages.updated_at` : seulement si le plan d'exécution et les volumes le justifient.

### Task A : Anomalies de pause et écran des temps
Serveur : anomalie calculée (`long_break`, `open_overnight`) avec seuils configurés ; liste à l'échelle de l'organisation
(chauffeur, fournisseur, tournée, période, anomalies). Mobile : alerte sur la carte d'activité. Back-office React : écran de
consultation et de correction des temps (motif obligatoire, permissions, anciennes et nouvelles valeurs à l'audit).

### Task B : Clôture de tournée par le chauffeur
Serveur : opération `tour.complete` (arrêts, colis, retours, anomalies ; transition du référentiel ; idempotente) ; événements
antérieurs à la clôture acceptés. Mobile : récapitulatif, motif si anomalies, hors ligne, état « en attente d'envoi ».

### Task C : Colis introuvables et anomalies
Serveur : anomalies de colis ouvertes à la clôture d'un retour et à la main ; investigation, colis retrouvé, régularisation
selon les règles ; permission dédiée. Back-office React : recherche, historique, investigation, décision.

### Task D : Finalisation
Analyse des échecs intermittents ; diagrammes ; points mineurs à risque métier ; relecture indépendante ; tests ; commits
locaux. Puis Phase 9.

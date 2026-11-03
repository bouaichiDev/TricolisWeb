# Application mobile — Phase 9 : Synchronisation avancée, conflits, performance, résilience

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. TDD : test rouge → code → vert.

**Goal:** durcir le moteur existant (phase 9 = durcissement, pas première implémentation) d'après l'audit du 2026-11-01 :
aucune perte de photo, signature ou opération, aucun blocage sans issue, et des mesures chiffrées.

**Décisions (mandat d'autonomie de l'utilisateur, 2026-11-01) :**
- L'arbitrage reste au serveur sur l'état courant : ni fusion automatique ni CRDT pour des événements de garde.
- Pas d'envoi par morceaux (une photo redimensionnée se renvoie entière), pas de service de premier plan ni de promesse de
  synchronisation permanente, pas de point d'accusé séparé (la réponse de l'envoi, enregistrée, est l'accusé).
- Une réponse 4xx qui n'est pas une validation métier ne rejette jamais la file d'attente.
- Aucun index sans mesure qui le justifie.

## Contrat commun (serveur et application)
- **Protocole** : `mobile.protocol` (courant) et `mobile.protocol_min`. Trop ancien → **426** `{code: 'upgrade_required', minProtocol}` :
  l'appareil arrête le passage et garde sa file, avec un message. Seul un **422** vaut refus de lot ; toute autre 4xx ou 5xx est temporaire.
- **Révocation** : un 403 ne vaut révocation que s'il porte un code JSON explicite (`access_revoked`, `scope_revoked`). Sans ce code
  (proxy…), erreur temporaire : ni périmètre effacé ni jeton supprimé.
- **Empreinte d'instantané** : `changes` accepte `etag` ; la réponse donne `etag`, et `snapshotsUnchanged: true` quand les instantanés
  (tours, lignes, retours, activités, emplacements) n'ont pas changé : ils sont alors omis et l'appareil garde les siens.
- **Resynchronisation** : curseur plus vieux que `mobile.sync.max_delta_days` → **410** `{code: 'resync_required'}` ; l'appareil refait le
  bootstrap du périmètre, puis retire ce que le serveur n'a plus servi (colis supprimés ou partis ailleurs), sans toucher à ses opérations
  en attente.
- **Curseur** : recouvrement porté à `mobile.sync.cursor_overlap_seconds` (120 s).
- **Limites** : compteur séparé pour les médias (`rate_limits.media_per_minute`).
- **Preuve refusée** : payload minimisé d'une preuve ou d'une livraison refusée conservé à l'audit ; l'appareil garde aussi le sien.

### Task 1 : Serveur
Contrat ci-dessus ; chaîne réception → préparation → chargement → livraison → retour en test de bout en bout, arrivées en désordre
comprises ; colis déclaré manquant à la réception refusé à la préparation ; rapport `tricolis:mobile-sync-report` ; mesures du lot de
200 opérations, de `changes`, des index candidats ; `docs/mobile/sync-protocol.md`.

### Task 2 : Application
Média illisible isolé, écriture atomique, chemins relatifs ; 4xx classées ; réveil perdu et minuterie ; délais réseau ; purge et index
locaux ; refus temporaires ; préservation à la déconnexion ; reprise de chargement après le départ ; écran « à traiter » ; listes
virtualisées ; redimensionnement des photos ; disque plein ; balayage des orphelins ; tâche de fond opportuniste ; compteurs de
diagnostic ; scénarios : mode avion 8 h, 1000 scans, 200 photos, réseau intermittent, coupure en milieu de lot, deux appareils,
tournée réaffectée, redémarrage.

### Task 3 : Vérification et commit
Relecture indépendante ; Pint, Pest complet, Vitest, mobile, Playwright ; README ; commit `feat(mobile): phase 9 — synchronisation,
conflits, performance`. Maestro reste en phase 10.

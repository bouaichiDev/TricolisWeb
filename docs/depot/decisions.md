# Dépôt V2 : ce qui est implémenté et ce qui attend une décision

Orientations reçues le 2026-11-14 : garder la couverture fonctionnelle d'AppIndoor dans les modèles V2.
Règle suivie : on implémente ce que l'ancienne application, le code ou les orientations définissent ; le reste
est décrit ici, question par question, sans règle inventée. Les choix d'implémentation marqués **(choix)**
sont réversibles et à valider.

## Implémenté sans règle nouvelle

### Refus de réception et réclamation depuis le dépôt (écarts 3 et 8)
- État `refused` au constat (colis présenté, non accepté). Permission distincte `receptions.refuse`.
- Motif obligatoire (texte) ; cause codée choisie dans `receptions.refusal_causes` quand la liste est remplie.
- Photos par l'opération de photo de constat existante.
- **(choix)** Un colis refusé n'est pas compté reçu, ne se range pas et n'ouvre pas d'anomalie automatique.
- Réclamation depuis le dépôt : opération `depot.claim.create`, mêmes types que le chauffeur
  (`mobile.claim_types`), client déduit de la commande du colis, permission `claims.create`, photos.

**Vérifié sur le téléphone branché** (Huawei STK-L21, Android 10, 2026-11-15, gestes adb, pas Maestro ;
captures `docs/captures/2026-11-15-telephone/`) : « Refusé » proposé avec le droit, motif exigé, refus
accepté par le serveur (`received`/`refused`, motif, aucune anomalie), colis absent des colis du dépôt ;
réclamation ouverte depuis la fiche colis (type, commande du colis, sans tournée). Corrigé après l'essai :
compteur « constatés » qui oubliait le refus, libellé « Reçu, Refusé », « Endommagé » coupé en deux,
réclamation sans message de confirmation. Photos de refus et de réclamation non essayées (caméra).

### Écart 9 : fin de préparation et quais
- Tables nouvelles `depot_docks` (quais par dépôt) et `tour_preparations` (fin de préparation, quai).
- **Aucun statut de tournée ajouté** : le cycle de la tournée reste inchangé ; l'état « préparation terminée »
  vit dans `tour_preparations`, pour ne pas toucher une tournée confirmée.
- **(choix)** Comme AppIndoor, la fin de préparation est permise avec un reste à préparer ; ce reste est
  enregistré et affiché.
- Fait : quais gérés au back-office (fiche dépôt, droit `depot_docks.manage`, désactivation sans suppression),
  opération `tour.preparation.finish`, bouton « Préparation terminée » puis « Changer de quai » sur le mobile,
  état affiché sur la fiche tournée du back-office. Vérifié sur le téléphone branché (captures 06 à 08) : reste
  annoncé, quai choisi puis changé (Q1 → Q2, deux audits), statut de la tournée inchangé (`planned`).

### Écart 19 (partie définie) : regrouper et dégrouper
- Colis d'une même commande seulement (garde existante). Audit `package.grouped` / `package.ungrouped`,
  visible dans l'historique du colis.

### Écart 14 : retrait client au dépôt
- Un service est un retrait quand son code figure dans `mobile.depot.pickup_service_codes` (réglage, vide par
  défaut : aucun service n'est inventé).
- Remise : bénéficiaire nommé, pièce présentée (type et 4 derniers caractères seulement **(choix RGPD)**),
  colis scannés, signature obligatoire, photos facultatives. Preuve de livraison sans arrêt, colis `delivered`.

### Écart 18 : transferts entre dépôts
- Tables nouvelles `depot_transfers`, `depot_transfer_packages`, `depot_transfer_receptions`.
- L'expédition génère, au dépôt d'arrivée, une réception attendue par client : source distincte de l'import,
  tracée et auditée. L'arrivée se constate par le flux de réception habituel.
- Transport : référence libre (camion, transporteur). **(choix)** Pas de lien à une tournée tant que le
  transport inter-dépôts n'est pas modélisé.

### Écart 15 (partie colis) : inventaire des colis
- Sessions par dépôt, comptage par emplacement, écarts calculés (manquant, inattendu, mal rangé), validation
  par permission `inventory.validate`. **(choix)** La validation n'a aucun effet automatique sur le stock ni
  sur les anomalies : les écarts sont listés, le responsable agit avec les outils existants.

### Écart 10 : architecture d'impression
- Côté mobile, adaptateurs séparés de la source du document (PDF, ZPL). Impression système disponible ;
  Bluetooth et réseau déclarés, non branchés tant que les modèles ne sont pas connus.

## Décisions nécessaires

### Refus
1. Liste des motifs de refus (l'ancienne table `TypeItems_List` « refus » n'a pas été fournie).
2. Un refus doit-il ouvrir une anomalie, une réclamation, ou un retour fournisseur ?

### Écart 10
3. Modèles d'imprimantes, langage (ZPL, TSPL, ESC/POS…), Bluetooth classique ou BLE, port réseau.

### Écart 15 (articles) et écart 16
4. La réception marchandise par article est-elle encore pratiquée, et pour quels clients ?
5. Unités : facteurs UV/UC/UR par article ou par client ? EAN par unité, unique ou non ?
6. Origine des quantités attendues par article (import ? format ?).
7. Palette : tenir le stock par palette (ALTER de `stock_balances`/`stock_movements`) ou palette comme
   emplacement enfant (sans ALTER) ? Format du n° UR, contenu des étiquettes UR et UV.
8. Moment de l'entrée en stock : scan, validation de ligne ou clôture. Acceptation d'une quantité non conforme.
9. Inventaire article : un écart crée-t-il une demande de correction à approuver ou un mouvement direct ?
   Gel des mouvements pendant la session ? Double comptage, tolérance, réservé ?

### Écart 17
10. Quel champ identifie une commande de sortie (`order_type` ?).
11. Réserver à la confirmation et consommer au prélèvement (change `ChangeOrderStatus`) ?
12. Choix d'emplacement (FIFO, imposé), panachage, prélèvement partiel, substitution.
13. Retour en stock à l'annulation (absent aujourd'hui).

### Écart 18
14. Le transport inter-dépôts passe-t-il par une tournée (véhicule, chauffeur) ?

### Écart 19
15. Reconditionnement (retirer des articles d'un colis) : que deviennent les unités retirées (nouveau colis,
    retour au stock, perte) ?
16. Shipment multi-commandes : faut-il regrouper des colis de commandes différentes (table nouvelle) ?

### Finalisation du mobile dépôt (2026-11-15)
17. Retrait client : quel(s) code(s) de service désignent un retrait au dépôt (`DEPOT_PICKUP_SERVICE_CODES`) ? Faut-il
    une transition `→ completed` déclarée pour ce service au référentiel (sinon le service garde son statut) ?
18. Transfert : la commande transférée doit-elle changer de dépôt (`orders.depot_id`) pour être planifiée depuis le
    dépôt d'arrivée ? Un colis manquant à l'arrivée doit-il ouvrir une anomalie d'office ?
19. Inventaire : qui reçoit `inventory.validate` ? Un écart validé doit-il ouvrir automatiquement une anomalie ou une
    demande de régularisation (aujourd'hui : aucun effet, le responsable agit à part) ?
20. Impression : modèles d'imprimante et langage (voir `docs/depot/impression.md`).

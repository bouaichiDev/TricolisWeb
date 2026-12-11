# Flux du dépôt : retrait client, transferts, inventaire

État au 2026-11-15 (commits `9cb232b`, `c8c553c2`, `52bd29b5`). Tables nouvelles uniquement, aucun `ALTER`.
Tout geste mobile est une opération idempotente de la file hors ligne (identifiant ULID tiré sur l'appareil).

## Retrait client au dépôt (objectif 4, écart 14)

- **Quels services** : ceux dont le code figure dans `DEPOT_PICKUP_SERVICE_CODES` (`config/depot.php`). Vide par
  défaut : aucun retrait n'est proposé tant que le métier n'a pas désigné le service. La démo du téléphone utilise
  un service `RETRAIT` créé pour l'essai.
- **Attendu** : service sans issue posée, d'une commande du dépôt, avec au moins un colis non remis. Chaque colis
  dit s'il est au stock du dépôt, son emplacement, sa palette (`DepotPickupsDue`, instantané `depotPickups`).
- **Remise** (`depot.pickup.handover`, droit `depot_pickups.handover`) : colis scannés (un colis d'un autre retrait
  n'est jamais associé), bénéficiaire nommé et rôle (client, mandataire), pièce **réduite à son type et ses 4
  derniers caractères** (choix RGPD, jamais de photo de pièce), signature obligatoire, photos facultatives, motif
  obligatoire si des colis manquent (remise partielle).
- **Effets** : preuve de livraison sans arrêt (`proofs_of_delivery.tour_stop_id` nul) ; colis remis « livrés »,
  retirés de leur palette, sortis du stock (mouvement `package_picked_up`) ; trace `depot_pickups` +
  `depot_pickup_packages` ; audit `depot_pickup.recorded` (sans les 4 caractères). Tous remis : le service reçoit
  l'issue `completed` **si le référentiel déclare la transition** ; sinon il garde son statut (dit dans l'audit).
- **Aucune tournée artificielle.**

## Transferts entre dépôts (objectif 5, écart 18)

- **Préparer** au départ (`depot_transfers.manage`) : créer vers un autre dépôt actif, ajouter des colis du stock
  (un colis n'est que dans un transfert en préparation), les scanner au chargement. Un colis hors transfert scanné
  au chargement est **refusé, jamais ajouté**.
- **Expédier** : les colis chargés partent (palette quittée, emplacement vidé, mouvement `package_transferred_out`) ;
  les non chargés restent au départ (expédition partielle, auditée). Une **réception attendue par client** naît au
  dépôt d'arrivée, numérotée de la référence `TRF-…`, reliée par `depot_transfer_receptions`.
- **Arriver** : par le flux de réception habituel (reçu, manquant, abîmé, refusé). **Un colis n'est au dépôt
  d'arrivée qu'une fois constaté reçu** ; il n'est plus au départ dès l'expédition (`DepotTransferRows::departed`).
- **Annuler** : seulement en préparation, motivé.
- **Décision restante** : un transfert passe-t-il par une tournée (véhicule, chauffeur) ? Aujourd'hui, transport en
  référence libre. La commande garde son dépôt d'origine (`orders.depot_id`) : la planifier depuis le dépôt
  d'arrivée demande une décision (réaffecter la commande ou non).

## Inventaire des colis (objectif 6, écart 15 partie colis)

- Distinct de l'inventaire des articles (exclu des diagrammes de stock) : tables `package_inventories`,
  `package_inventory_lines`, `package_inventory_scans`.
- **Ouvrir** (`inventory.count`) sur le dépôt, une zone ou un emplacement (et ses enfants) : la liste attendue est
  figée. Pas deux sessions sur un périmètre qui se chevauche.
- **Scanner** : l'agent scanne l'emplacement où il est, puis les colis. Chaque scan est gardé tel quel (doublons,
  codes inconnus) ; un code ambigu n'est rattaché à aucun colis. Un scan refusé n'entraîne pas les suivants.
- **Écarts** (`InventoryReport`, calculés à la lecture) : trouvé, mal rangé, manquant, inattendu (code inconnu,
  déjà sorti, en transfert, hors périmètre, ailleurs), doublons.
- **Décider** au back-office (`inventory.validate`) : valider, ou rejeter avec une note. **Aucune décision ne corrige
  le stock** ; un colis non scanné n'est jamais sorti d'office.

## Back-office

Page « Opérations dépôt » (`/depot-operations`) : colis sans fiche, retraits, transferts, inventaires (un onglet par
droit `*.view`). Historique d'impression dans la fiche colis.

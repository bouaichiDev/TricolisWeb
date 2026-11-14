# Dépôt V2 : analyse du modèle existant avant les écarts 9 à 19

Analyse faite le 2026-11-14, en lecture seule, avant tout changement de schéma. Sources : migrations,
modules `app/Modules/*`, `config/*.php`, diagrammes `Conception/Diagramme/Classe/classes-interne.puml` et
`classes-partagees.puml`, cahiers `Phase7_Backend_Customer_Stock_Strict_Diagrams.md` et
`portailClient/Phase5_…Stock…md`, matrice `docs/mobile/parite-depot-appindoor.md`.

## 1. Les cinq blocs et leurs liens

```
customers ─┬─ orders ── order_lines ── catalog_item_id ──► customer_catalog_items
           │    │            ▲                                     ▲
           │    │            │ package_order_lines (qté)           │ catalog_item_id (nullable)
           │    └─ packages ─┘   parent_package_id (même commande)  stock_items ── stock_balances ── stock_locations ── depots
           │         │ current_stock_location_id ───────────────────────────────────────────▲
           │         ├─ reception_packages ── receptions (client, dépôt ; nées de l'import)
           │         ├─ package_anomalies (dépôt, tournée, emplacement ; source)
           │         └─ order_service_packages ── order_services ── tour_stop_services ── tour_stops ── tours ── depots
           └─ claims (client obligatoire, tournée facultative)
```

- **Colis** (`packages`) : `order_id` obligatoire, code-barres unique global, `status` chaîne libre (aucune source
  `package` au référentiel). Pas de `depot_id` : le dépôt se lit par l'emplacement courant ou la commande.
  Hiérarchie `parent_package_id` gardée par `PackageHierarchyGuard` : même commande, sans cycle, profondeur 5.
- **Articles** : deux codes distincts, `customer_catalog_items` (référentiel client) et `stock_items` (stock),
  reliés par `catalog_item_id` facultatif. **Aucune unité (UV/UC/UR), aucun facteur, aucune palette.**
- **Stock** : quantités par article et emplacement (`stock_balances`). Seul point d'écriture :
  `CreateStockMovementAction` (immuable, verrouillé, audité ; pas de mouvement entre dépôts). Le colis n'entre
  pas dans le stock comptable : le ranger ne crée aucun mouvement.
- **Commandes** : `orders.order_type` libre et non interprété. Le stock est consommé à la confirmation
  (`ChangeOrderStatus` → `ConsumeOrderStock`, une source par ligne). `order_lines.prepared_quantity` existe mais
  n'est jamais écrit.
- **Tournées** : `TourStatus` draft, confirmed, planned, in_progress, completed, cancelled ; transitions au
  référentiel. La préparation est par colis (`order_service_packages` : pending → prepared, ou signalement
  manquant/endommagé avec motif). Aucun quai.

## 2. Ce que chaque écart touche

| Écart | Existe | Manque | Schéma nécessaire |
|---|---|---|---|
| Refus et réclamation au dépôt | constat présence/état (string 16), causes de dommage, anomalie « endommagé » auto, photos de constat, `CreateClaimAction` + photos `claim_photo` | état « refusé », motifs de refus, opération de réclamation dépôt | **aucun** : `refused` tient dans `reception_packages.condition` |
| 9 Préparation et quais | lignes `prepared`, chargement | fin de préparation, quais par dépôt | tables nouvelles `depot_docks`, `tour_preparations` ; aucun ALTER |
| 10 Impression | PDF et ZPL servis (`format=zpl`), impression système `expo-print` | adaptateurs Bluetooth et réseau, choix d'imprimante | aucun |
| 14 Retrait client | preuve de livraison sans arrêt (`tour_stop_id` nullable), issue `delivered`, signature et photos | désignation du service « retrait », opération de remise | aucun |
| 15 Inventaire | demandes de correction de stock, anomalies introuvable/réapparu | sessions, comptages, écarts, validation | tables nouvelles ; articles : évolution de conception |
| 16 Réception article | réception et constat au colis, mouvement d'entrée possible | unités, lignes attendues, palettes, étiquettes UR/UV | tables nouvelles, peut-être ALTER du stock (§4) |
| 17 Sorties au scan | consommation à la confirmation, réservations manuelles | prélèvement, multi-emplacement, retour en stock | tables nouvelles ; change le moment de consommation |
| 18 Transferts | réceptions, constat à l'arrivée | modèle de transfert, réception générée | tables nouvelles ; liaison sans ALTER de `receptions` |
| 19 Regroupement | `parent_package_id`, garde de hiérarchie | gestes regrouper/dégrouper, historique | aucun (même commande) |

## 3. Contraintes déjà encodées qui s'appliquent

- Une réception, une commande et un colis naissent de l'import. Le scan ne crée rien. Une création hors import
  est distincte, autorisée et auditée (`exceptional_creations`).
- Une anomalie ne modifie jamais le stock comptable : seule une demande de correction approuvée crée un mouvement.
- Un mouvement de stock est immuable et ne relie jamais deux dépôts.
- Hors ligne d'abord : `operationId` idempotent, `expectedVersion`, conflit 409, aucune écriture locale du cache.
- Les cahiers de phase 7 et 5 interdisent `StockReceipt`, `StockInventory`, `StockCount`, `StockTransfer` et
  `unit` sans décision de conception. Les ajouter est une évolution à acter (comme `StockAdjustmentRequest`).

## 4. Points structurants relevés

- **Palette et stock** : tenir le stock par palette impose soit un `ALTER` de `stock_balances` et
  `stock_movements` (`logistic_unit_id`, nouvelle unicité), soit de modéliser la palette comme un emplacement
  enfant (aucun ALTER). Un colis ne peut pas servir de palette : `order_id` y est obligatoire.
- **Regroupement multi-commandes** : interdit par `PackageHierarchyGuard` et `packages.order_id`. Un
  « shipment » multi-commandes demande une table nouvelle.
- **Réservation incohérente probable** : `ConsumeOrderStock` ne consomme ni ne libère la réservation de la ligne,
  qui réduit donc son propre disponible à la confirmation. À confirmer par un test avant le portage de l'écart 17.
- **Diagrammes en retard sur le code** : `classes-interne.puml` n'a ni `ReceptionException`, ni
  `ExceptionalCreation`, ni `MobileOperation`. Les classes ajoutées par ces écarts y sont reportées (§ fichier
  `decisions.md`).
- **Mobile** : aucun module Bluetooth ni socket TCP installé. Un test (`sync/__tests__/nativeConfig.test.ts`)
  fige les permissions Android à la seule caméra : un adaptateur natif demandera de le faire évoluer.

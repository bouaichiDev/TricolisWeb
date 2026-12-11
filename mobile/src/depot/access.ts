/** Ce que les permissions reçues du serveur (`profile.permissions`) ouvrent dans l'espace Dépôt. */
export interface DepotAccess {
  /** Le flux ne sert ni réception ni colis sans `receptions.view` : leurs écrans n'auraient rien de vrai à montrer. */
  receptions: boolean
  check: boolean
  closeReception: boolean
  /** Clôture exceptionnelle (colis non constatés), motivée et signée : un droit en plus de clôturer. */
  closePartial: boolean
  /** Refuser un colis présenté (il n'entre pas au dépôt) : un droit en plus de constater. */
  refuse: boolean
  /** Ouvrir une réclamation sur un colis du dépôt. */
  claim: boolean
  stock: boolean
  /** Créer, charger, placer et démonter les palettes (`pallets.manage`). */
  pallets: boolean
  /** Associer ou retirer un code-barres externe (`package_barcodes.manage`). */
  aliases: boolean
  /** Créer ou modifier un emplacement (`stock_locations.create` / `.update`). */
  locationsCreate: boolean
  locationsUpdate: boolean
  /** Enregistrer un colis sans fiche (`packages.create_exceptional`). */
  provisional: boolean
  store: boolean
  prepare: boolean
  returns: boolean
  /** Remettre un retrait client au dépôt (`depot_pickups.handover`). */
  pickups: boolean
  /** Préparer et expédier un transfert (`depot_transfers.manage`) ; l'arrivée se constate par la réception. */
  transfers: boolean
  /** Inventorier les colis (`inventory.count`). */
  inventory: boolean
}

export function depotAccess(permissions: readonly string[]): DepotAccess {
  const has = (permission: string) => permissions.includes(permission)
  const receptions = has('receptions.view')

  return {
    receptions,
    check: receptions && has('receptions.check'),
    closeReception: receptions && has('receptions.close'),
    closePartial: receptions && has('receptions.close') && has('receptions.close_partial'),
    refuse: receptions && has('receptions.check') && has('receptions.refuse'),
    claim: receptions && has('claims.create'),
    stock: receptions,
    pallets: receptions && has('pallets.manage'),
    aliases: receptions && has('package_barcodes.manage'),
    locationsCreate: has('stock_locations.create'),
    locationsUpdate: has('stock_locations.update'),
    provisional: has('packages.create_exceptional'),
    store: receptions && has('packages.store'),
    prepare: has('tours.prepare'),
    returns: has('tours.receive_returns'),
    pickups: has('depot_pickups.handover'),
    transfers: has('depot_transfers.manage'),
    inventory: has('inventory.count'),
  }
}

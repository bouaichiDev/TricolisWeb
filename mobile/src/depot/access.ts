/** Ce que les permissions reçues du serveur (`profile.permissions`) ouvrent dans l'espace Dépôt. */
export interface DepotAccess {
  /** Le flux ne sert ni réception ni colis sans `receptions.view` : leurs écrans n'auraient rien de vrai à montrer. */
  receptions: boolean
  check: boolean
  closeReception: boolean
  /** Clôture exceptionnelle (colis non constatés), motivée et signée : un droit en plus de clôturer. */
  closePartial: boolean
  stock: boolean
  store: boolean
  prepare: boolean
  returns: boolean
}

export function depotAccess(permissions: readonly string[]): DepotAccess {
  const has = (permission: string) => permissions.includes(permission)
  const receptions = has('receptions.view')

  return {
    receptions,
    check: receptions && has('receptions.check'),
    closeReception: receptions && has('receptions.close'),
    closePartial: receptions && has('receptions.close') && has('receptions.close_partial'),
    stock: receptions,
    store: receptions && has('packages.store'),
    prepare: has('tours.prepare'),
    returns: has('tours.receive_returns'),
  }
}

/** Un emplacement du dépôt où l'on peut ranger (`PackageRows::location`). */
export interface StockLocationRow {
  [key: string]: unknown
  id: string
  depotId: string
  code: string
  barcode: string | null
  zone: string | null
  /** Statut du référentiel `stock_location` (« temporary » : emplacement d'attente) ; absent d'une ligne reçue avant son ajout. */
  status?: string
}

/** Un colis présent au dépôt, tel que le serveur le sert (`PackageRows::package`). */
export interface PackageRow {
  [key: string]: unknown
  id: string
  barcode: string | null
  reference: string | null
  description: string | null
  quantity: number | null
  weight: number | null
  status: string
  /** Libellés des types (référentiel `types`) : nature du colis, type de regroupement. */
  packageType: string | null
  groupingType: string | null
  order: { id: string | null; number: string | null; customer: { code: string | null; name: string | null } }
  reception: { id: string; displayNumber: string } | null
  locationId: string | null
  locationCode: string | null
  content: { name: string | null; articleCode: string | null; quantity: number | null }[]
  updatedAt: string | null
}

/**
 * Ce que l'appareil sait de plus que le serveur sur un colis : un rangement
 * en attente d'envoi, ou un rangement en conflit (avec l'état serveur).
 */
export type StoreState =
  | { kind: 'pending'; operationId: string; locationId: string; locationCode: string }
  | { kind: 'conflict'; operationId: string; proposedCode: string; server: Partial<PackageRow>; message: string | null }
  /** Le dernier rangement de l'agent, refusé par le serveur : l'emplacement du serveur reste. */
  | { kind: 'rejected'; operationId: string; proposedCode: string; message: string | null }

export interface PackageView extends PackageRow {
  local: StoreState | null
}

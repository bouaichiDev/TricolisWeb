import type { Photo } from '../entryMode'

export const PICKUP_HANDOVER = 'depot.pickup.handover'

/** Un colis d'un retrait attendu (`DepotPickupsDue`) : au stock du dépôt ou non, déjà remis ou non. */
export interface PickupPackage {
  servicePackageId: string
  packageId: string
  barcode: string | null
  aliases: string[]
  lineStatus: string | null
  handedOver: boolean
  atDepot: boolean
  locationCode: string | null
  palletReference: string | null
}

/** Un service « retrait » attendu au dépôt, tel que le serveur le sert. */
export interface PickupRow {
  [key: string]: unknown
  id: string
  orderId: string
  orderNumber: string | null
  externalReference: string | null
  customerName: string | null
  serviceName: string | null
  status: string | null
  contactName: string | null
  packages: PickupPackage[]
}

/** Ce que l'agent voit : le retrait recouvert de sa remise encore sur l'appareil (ou refusée). */
export interface PickupView extends PickupRow {
  /** Une remise attend l'envoi : les colis qu'elle cite sont montrés remis. */
  waiting: boolean
  problem: { operationId: string; message: string | null } | null
  /** Colis encore à remettre (ni remis, ni dans une remise en attente). */
  remaining: PickupPackage[]
}

export type RecipientRole = 'customer' | 'proxy'
export const RECIPIENT_ROLES: RecipientRole[] = ['customer', 'proxy']
/** Types de pièce proposés (`depot.pickup.identity_types`) ; seuls le type et 4 caractères partent. */
export const IDENTITY_TYPES = ['id_card', 'passport', 'driving_license', 'residence_permit', 'other'] as const
export type IdentityType = (typeof IDENTITY_TYPES)[number]

export interface HandoverInput {
  recipientName: string
  recipientRole: RecipientRole
  identityType: IdentityType | null
  identityLast4: string | null
  /** Lignes de service des colis scannés et remis. */
  handed: string[]
  missingReason: string | null
  signature: Photo
  photos: Photo[]
  remark: string | null
}

/** Transport entrant d'une réception exceptionnelle (champs legacy : camion, chauffeur, transporteur). */
export interface IncomingTransport {
  truckPlate?: string
  driverName?: string
  carrier?: string
}

export type ExceptionalKind = 'reception' | 'package' | 'package_link'

/** Une création exceptionnelle tracée (écart 4) : distincte de l'import, motivée et auditée. */
export interface ExceptionalCreation {
  id: string
  kind: ExceptionalKind
  kindLabel: string
  receptionId: string
  subjectType: string
  subjectId: string
  reason: string
  incomingTransport: IncomingTransport | null
  barcode: string | null
  orderNumber: string | null
  receptionExceptionId: string | null
  createdAt: string | null
  createdBy: string | null
}

/** Un colis inconnu signalé au dépôt (écart 2). */
export interface ReceptionException {
  id: string
  receptionId: string
  code: string
  comment: string | null
  status: string
  statusLabel: string | null
  reportedAt: string | null
  reportedBy: string | null
  resolution: string | null
  resolutionLabel: string | null
}

export interface ExceptionalReceptionPayload {
  customerId: string
  depotId: string
  externalNumber?: string
  reason: string
  incomingTransport?: IncomingTransport
}

export interface ExceptionalPackagePayload {
  orderId: string
  barcode: string
  reason: string
  description?: string
  receptionExceptionId?: string
}

export interface ExceptionalLinkPayload {
  packageBarcode: string
  reason: string
  receptionExceptionId?: string
}

/**
 * Trajet entre deux arrêts — période de conduite de `TourListResource`.
 *
 * Il porte l'arrêt vers lequel il mène, jamais celui d'où il part : c'est ce
 * qui permet de l'afficher juste avant le bon arrêt même quand la composition
 * en cours en masque certains.
 */
export interface TourLeg {
  tourStopId: string | null
  distanceMeters: number
  /** Nul tant qu'aucun itinéraire n'a été calculé depuis l'ajout du champ. */
  travelMinutes: number
}

/** Arrêt d'une tournée — `TourStopResource`. */
export interface TourStop {
  handledLoad?: StopLoad
  truckLoad?: StopLoad & {
    weightExceeded: boolean
    volumeExceeded: boolean
    peakWeightKg?: number
    peakVolumeM3?: number
  }
  id: string
  tourId: string
  addressId: string
  sequence: number
  status: string
  addressLabel?: string | null
  serviceCount?: number
  /** Nuls tant que l'adresse n'est pas géocodée : l'arrêt existe sans être traçable. */
  latitude?: number | null
  longitude?: number | null
  /** Services **actifs** de l'arrêt : ce qu'on peut en retirer. */
  orderServiceIds?: string[]
  /** Commandes posées sur l'arrêt, sans doublon : de quoi remonter à chacune. */
  orders?: StopOrder[]
  /** Temps total sur place, somme des services actifs de l'arrêt. */
  totalServiceMinutes?: number
}

export interface StopLoad {
  weightKg: number
  volumeM3: number
  packageCount: number
  weightComplete: boolean
  volumeComplete: boolean
}

/** Une commande vue depuis l'arrêt qui la dessert. */
export interface StopOrder {
  id: string
  orderNumber: string | null
  customerReference: string | null
  customerId: string
  customerName: string | null
  weight: number
  volume: number
  packageCount: number
  /** Temps que le camion passe ici pour cette commande. */
  serviceMinutes: number
  services: {
    id: string
    serviceNumber: string
    name: string | null
    code: string | null
    minutes: number
    status: string
  }[]
}

import type { TourLeg, TourStop } from './tourStop'

// Les types d'arrêt vivent à part ; réexportés pour ne rien changer aux imports.
export type { StopLoad, StopOrder, TourLeg, TourStop } from './tourStop'

/** Tournée — `TourListResource` / `TourDetailResource`. */
export interface Tour {
  id: string
  organizationId: string
  tourNumber: string
  tourDate: string | null
  agencyId: string
  depotId: string | null
  providerId: string | null
  vehicleId: string | null
  driverId: string | null
  tourType: string | null
  instructions: string | null
  plannedStartAt: string | null
  plannedEndAt: string | null
  /** Rendus par `TourDetailResource` seulement : la liste n'en a pas l'usage. */
  actualStartAt?: string | null
  actualEndAt?: string | null
  totalWeight: number | string
  totalVolume: number | string
  totalPackages: number
  totalCustomers: number
  drivingTimeMinutes: number
  workingTimeMinutes: number
  distanceMeters: number
  status: string
  /** Fin de préparation au dépôt et quai (écart 9), sur la fiche seulement. */
  preparation?: { finishedAt: string | null; remaining: number; dock: { code: string; name: string } | null } | null
  /** Premier départ, qui fige les ressources ; nul avant. Sur la fiche seulement. */
  resourcesCapturedAt?: string | null
  stopCount?: number
  /** Rendus par la liste : la colonne montre qui conduit, avec quoi. */
  driverName?: string | null
  vehicleRegistration?: string | null
  /** Capacités du véhicule affecté, pour signaler un chargement qui les dépasse. */
  vehicleCapacity?: {
    weight: number | string
    volume: number | string
    pallets: number
  } | null
  /** Commandes distinctes de la tournée ; rendu seulement avec les arrêts. */
  orderCount?: number
  /**
   * Qui réserve ce brouillon, nommé.
   *
   * Nul hors brouillon : l'exclusivité cesse dès que la tournée est validée ou
   * annulée, et afficher un nom laisserait croire le contraire.
   */
  plannedBy?: { id: string; name: string } | null
  /**
   * Qui compose la tournée en ce moment.
   *
   * Distinct du créateur : la réservation se prend au premier geste et se rend
   * quand on a fini, **sans que le statut bouge**.
   */
  lockedBy?: { id: string; name: string } | null
  lockedAt?: string | null
  /** Rendu seulement sur `?withStops=1` : la vue en colonnes les montre. */
  stops?: TourStop[]
  /** Rendus avec les arrêts : le trajet qui mène à chacun. */
  legs?: TourLeg[]
  /** Charge (`TourLoad`, même calcul que `total*`) ; complétude `null` si la tournée est figée. */
  load?: TourLoad
  /** Ensemble roulant (véhicule + remorques) ; rendu sur la fiche seulement, `null` sans véhicule. */
  combination?: TourCombination | null
  /** Capacité nette par code d'unité (4 décimales), engins embarqués déduits ; sur la fiche seulement. */
  capacities?: Record<string, string>
  /** Engins de manutention embarqués ; sur la fiche seulement. */
  handlingEquipment?: TourEquipment[]
  /** Équipage hors chauffeur principal (`TourCrewMemberResource`), sur la fiche seulement. */
  crew?: TourCrewMember[]
}

/** Engin embarqué : la place qu'il occupe se retire de la capacité. */
export interface TourEquipment {
  id: string
  code: string
  name: string
  weightKg: number
  occupiedVolumeM3: number | string
  occupiedFloorM: number | string
}

/** Personne de l'équipage ; `teamId` renseigné quand elle y est venue avec une équipe. */
export interface TourCrewMember {
  driverId: string
  name: string | null
  role: 'driver' | 'helper'
  teamId: string | null
}

/** Capacités et dimensions de l'ensemble roulant d'une tournée (`CombinationPayload`). */
export interface TourCombination {
  /** Remorques attelées, dans l'ordre de l'ensemble. */
  trailers: { id: string; code: string; registrationNumber: string; position: number }[]
  payloadKg: number | string
  volumeM3: number | string
  pallets: number
  floorLengthM: number | string | null
  grossWeightKg: number | null
  axleWeightKg: number | null
  lengthM: number | string | null
  widthM: number | string | null
  heightM: number | string | null
}

/** Charge d'une tournée : `…Complete` à `false`, un colis sans mesure, le total est un minimum. */
export interface TourLoad {
  weightKg: number | null
  weightComplete: boolean | null
  volumeM3: number | null
  volumeComplete: boolean | null
  packageCount: number
  /** Encore à bord après livraisons et déchargements ; `null` si figée. */
  remaining: { weightKg: number | null; volumeM3: number | null; packages: number } | null
  frozen: boolean
}

/** « ≥ » devant un total incomplet. */
export const atLeast = (complete: boolean | null | undefined): string => (complete === false ? '≥ ' : '')

/**
 * Creation / modification d'une tournee — `StoreTourRequest`.
 *
 * Le statut n'est pas saisi : une tournee nait au brouillon et change d'etat
 * par les passages du referentiel, depuis sa fiche. Le numero non plus : le
 * serveur l'attribue, un entier qui avance de un.
 */
export interface TourPayload {
  tourDate: string
  agencyId: string
  depotId: string | null
  providerId: string | null
  vehicleId: string | null
  driverId: string | null
  tourType: string | null
  instructions: string | null
  plannedStartAt: string | null
  plannedEndAt: string | null
  status?: string
}

export interface TourStatistics {
  tourCount: number
  weightKg: number
  volumeM3: number
  packageCount: number
  distanceMeters: number
  drivingMinutes: number
  routedCount: number
}

export interface TourFilters {
  page: number
  perPage: number
  search?: string
  status?: string
  agencyId?: string
  depotId?: string
  providerId?: string
  driverId?: string
  vehicleId?: string
  tourDate?: string
  tourDateFrom?: string
  tourDateTo?: string
  /** Charge les arrêts sous chaque tournée, pour la vue en colonnes. */
  withStops?: boolean
  stopLoadsFor?: string
  withStopLoads?: boolean
  withStats?: boolean
  /**
   * Montre aussi la composition en cours.
   *
   * Réservé à la carte : c'est elle qui compose, et se cacher son propre
   * travail lui ôterait toute utilité. Le serveur ne l'accorde que pour les
   * tournées que l'appelant retient lui-même.
   */
  includePending?: boolean
  sort?: string
  direction?: 'asc' | 'desc'
}

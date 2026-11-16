import type { CameraPreset } from '@/sim/model/types'

/**
 * Cadrages cinématiques par type d'étape (position de caméra, point visé),
 * à hauteur de l'action : 10 à 17 m des personnages, la vue générale étant
 * réservée aux étapes de bureau et aux trajets longs.
 */
type V = [number, number, number]

export const CAMERA_PRESETS: Record<CameraPreset, { pos: V; target: V }> = {
  overview: { pos: [26, 30, 30], target: [0, 0, -6] },
  shipper: { pos: [-25.5, 7.5, -2.5], target: [-34, 0.8, -11.5] },
  'road-west': { pos: [-9, 11, 9], target: [-20, 0, -4] },
  'road-east': { pos: [30, 11, 9], target: [20, 0, -4] },
  depotA: { pos: [9.5, 10.5, -3.5], target: [1, 0.8, -15] },
  'depotA-docks': { pos: [3.2, 6.8, -1.2], target: [-4, 0.8, -10.8] },
  racks: { pos: [6.5, 6, -11], target: [1, 1, -20.5] },
  prep: { pos: [15.5, 6.8, -3], target: [8.6, 0.8, -11.8] },
  counter: { pos: [17.5, 5.4, -11], target: [12, 1, -18.2] },
  customer: { pos: [40.5, 5.8, -1.6], target: [33.6, 1, -9.6] },
  depotB: { pos: [31.5, 8, 4.2], target: [24, 0.8, 13.6] },
  transfer: { pos: [20, 18, 18], target: [8, 0, 2] },
}

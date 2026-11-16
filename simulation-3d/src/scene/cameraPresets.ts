import type { CameraPreset } from '@/sim/model/types'

/** Cadrages par type d'étape (position de caméra, point visé). */
type V = [number, number, number]

export const CAMERA_PRESETS: Record<CameraPreset, { pos: V; target: V }> = {
  overview: { pos: [34, 46, 44], target: [0, 0, -4] },
  shipper: { pos: [-22, 17, 6], target: [-34, 0, -13] },
  'road-west': { pos: [-8, 21, 15], target: [-20, 0, -5] },
  'road-east': { pos: [32, 21, 15], target: [20, 0, -4] },
  depotA: { pos: [16, 26, 10], target: [1, 0, -15] },
  'depotA-docks': { pos: [5, 15, 3], target: [-4, 0, -12] },
  racks: { pos: [8.5, 12, -7.5], target: [0.8, 1, -20.3] },
  prep: { pos: [19, 15, 1], target: [8, 0, -12] },
  counter: { pos: [21, 11, -7], target: [12, 0.5, -18.5] },
  customer: { pos: [43, 12, 3], target: [34, 0.5, -9] },
  depotB: { pos: [35, 16, 1], target: [24, 0, 14] },
  transfer: { pos: [22, 26, 26], target: [8, 0, 2] },
}

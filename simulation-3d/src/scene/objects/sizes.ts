import type { PackageState } from '@/sim/model/types'

/** Dimensions des cartons (m) : compatibles avec les cases de palette (0,56 × 0,38). */
export const BOX_SIZE: Record<PackageState['size'], [number, number, number]> = {
  S: [0.42, 0.3, 0.32],
  M: [0.52, 0.42, 0.34],
  L: [0.54, 0.62, 0.34],
}

import { truckLineStage } from '@/driver/returns/stage'
import type { ReturnCodes, TruckLine } from '@/driver/returns/types'

const codes = { unloaded: 'unloaded', returned: 'returned', known: true } as ReturnCodes
const line = (shown: string, pending = false) => ({ shown, pending }) as TruckLine

describe('où en est le déchargement d’un colis', () => {
  it('sur l’appareil tant qu’un geste attend l’envoi, même déjà déchargé à l’écran', () => {
    expect(truckLineStage(line('unloaded', true), codes)).toBe('device')
    expect(truckLineStage(line('loaded', true), codes)).toBe('device')
  })

  it('reçu par le serveur une fois déchargé : pas encore confirmé', () => {
    expect(truckLineStage(line('unloaded'), codes)).toBe('server')
  })

  it('confirmé au dépôt quand le colis est retourné', () => {
    expect(truckLineStage(line('returned'), codes)).toBe('depot')
  })

  it('rien à dire sur un colis encore dans le camion', () => {
    expect(truckLineStage(line('loaded'), codes)).toBeNull()
  })
})

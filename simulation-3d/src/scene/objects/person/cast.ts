/**
 * Distribution : quel modèle (squelette commun Quaternius) habille quel
 * personnage, et quelles couleurs de tenue lui sont appliquées.
 */
import type { CharacterKey } from '@/scene/assets/catalog'

export interface CastEntry {
  model: CharacterKey
  /** Nom de matériau du modèle → couleur sRGB de remplacement. */
  tint?: Record<string, string>
}

const TRICOLIS_NAVY = '#1f3a7a'

export const CAST: Record<string, CastEntry> = {
  'clk-lucas': { model: 'workerMale' },
  'clk-nadia': { model: 'workerFemale' },
  'drv-karim': { model: 'casual', tint: { LightBrown: TRICOLIS_NAVY, LightBlue: '#2b2f36' } },
  'drv-sophie': { model: 'womanSleeve', tint: { White: TRICOLIS_NAVY, Orange: '#2b2f36' } },
  'shp-paul': { model: 'hoodie', tint: { Purple: '#3f6212' } },
  'pln-ines': { model: 'womanDress', tint: { LimeGreen: '#4c1d95' } },
  'rcp-client': { model: 'business', tint: { Suit: '#334155' } },
}

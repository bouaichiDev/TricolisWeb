import { fr } from '@/i18n/fr'

import type { IconName } from './Icon'
import { StatusBadge } from './StatusBadge'
import type { Tone } from './theme'

/** Où en est une opération : trois états qui ne se confondent jamais. */
export type OperationStage = 'device' | 'server' | 'depot'

const STAGES: Record<OperationStage, { tone: Tone; icon: IconName }> = {
  device: { tone: 'warning', icon: 'smartphone' },
  server: { tone: 'info', icon: 'server' },
  depot: { tone: 'success', icon: 'warehouse' },
}

interface StageBadgeProps {
  stage: OperationStage
  /** Un libellé plus précis pour le même état (« En attente d'envoi »). */
  label?: string
  testID?: string
}

/**
 * Enregistré sur l'appareil, reçu par le serveur, confirmé au dépôt. Seul `depot` est en
 * vert : ce qui attend, ou ce que le serveur a seulement reçu, n'a jamais l'air confirmé.
 */
export function StageBadge({ stage, label, testID }: StageBadgeProps) {
  return <StatusBadge label={label ?? fr.ui.stage[stage]} {...STAGES[stage]} testID={testID} />
}

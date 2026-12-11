import type { ReturnCondition, TruckLine, UnloadInput } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'

import { ConditionSheet } from './ConditionSheet'

interface UnloadSheetProps {
  line: TruckLine | null
  /** États servis par l'API (`settings.returns.conditions`). */
  conditions: ReturnCondition[]
  onSave: (input: UnloadInput) => Promise<void>
  onClose: () => void
}

/** Décharger un colis de son camion, au retour d'une tournée. */
export function UnloadSheet({ line, conditions, onSave, onClose }: UnloadSheetProps) {
  const code = line?.package.barcode ?? line?.package.id ?? ''
  return <ConditionSheet visible={line !== null} title={fr.returns.sheet.title(code)} saveLabel={fr.returns.sheet.save} conditions={conditions} testPrefix="unload" onSave={onSave} onClose={onClose} />
}

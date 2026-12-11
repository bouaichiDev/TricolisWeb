import type { ReactNode } from 'react'

import type { EntryMode } from '@/depot/entryMode'
import type { OperationStage, ScanResultTone } from '@/ui'
import { ScanResult } from '@/ui'

import { ScanField } from './ScanField'

/** Ce qu'un scan répond à l'agent. Tous les écrans de scan du dépôt parlent ainsi. */
export interface ScanNotice {
  tone: ScanResultTone
  title?: string | null
  code?: string | null
  message?: string | null
  stage?: OperationStage | null
}

interface ScanDockProps {
  notice: ScanNotice | null
  /** Absent : l'écran ne prend plus de scan (réception close), le retour reste lisible. */
  onCode?: (code: string, mode: EntryMode) => void
  onCamera?: () => void
  cameraTestID?: string
  focusToken?: number
  autoFocus?: boolean
  noticeTestID?: string
  /** Les gestes sur le dernier scan. */
  actions?: ReactNode
}

/**
 * Le retour du dernier scan et le champ, dans le pied de l'écran : à portée de pouce, remontés avec le clavier,
 * et toujours visibles quel que soit le défilement de la liste. Le champ reste monté : il garde son focus.
 */
export function ScanDock({ notice, onCode, onCamera, cameraTestID, focusToken, autoFocus, noticeTestID = 'scan-notice', actions }: ScanDockProps) {
  return (
    <>
      {notice ? <ScanResult {...notice} messageTestID={noticeTestID} testID="scan-result">{actions}</ScanResult> : null}
      {onCode ? <ScanField onCode={onCode} onCamera={onCamera} cameraTestID={cameraTestID} focusToken={focusToken} autoFocus={autoFocus} /> : null}
    </>
  )
}

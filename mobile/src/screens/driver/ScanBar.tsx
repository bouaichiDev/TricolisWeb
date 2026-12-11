import { type ReactNode, useState } from 'react'

import { CameraScanner } from '../depot/CameraScanner'
import { ScanField } from '../depot/ScanField'

interface ScanBarProps {
  onCode: (code: string) => void
  cameraTestID?: string
  /** Enchaîner à la caméra : la vue reste ouverte entre deux colis, le retour du dernier par-dessus. */
  continuous?: boolean
  overlay?: ReactNode
}

/**
 * Le champ de scan, avec sa caméra : le même dessin que partout au dépôt. Il ne prend pas le focus de lui-même ;
 * une douchette tape dedans dès le premier appui, puis il le garde d'un code à l'autre.
 */
export function ScanBar({ onCode, cameraTestID, continuous, overlay }: ScanBarProps) {
  const [camera, setCamera] = useState(false)

  return (
    <>
      <ScanField onCode={onCode} autoFocus={false} onCamera={() => setCamera(true)} cameraTestID={cameraTestID} />
      <CameraScanner visible={camera} onCode={onCode} onClose={() => setCamera(false)} continuous={continuous} overlay={overlay} />
    </>
  )
}

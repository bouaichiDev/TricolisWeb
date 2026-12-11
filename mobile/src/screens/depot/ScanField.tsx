import { useEffect, useRef, useState } from 'react'
import type { TextInputInstance } from 'react-native'

import type { EntryMode } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { IconButton, TextField } from '@/ui'

interface ScanFieldProps {
  /** `mode` : douchette (le champ a reçu le code sans qu'on y touche) ou clavier (l'agent l'a tapé). */
  onCode: (code: string, mode: EntryMode) => void
  autoFocus?: boolean
  /** Le bouton caméra, dans le champ : pas une ligne de plus à l'écran. */
  onCamera?: () => void
  cameraTestID?: string
  /** Change de valeur : le champ reprend le focus (fiche refermée, retour sur l'écran). */
  focusToken?: number
}

/** Le temps qu'une fiche (`Modal`) rende la main : avant, Android ignore la demande de focus. */
const AFTER_SHEET_MS = 120

/**
 * Le champ de scan : une douchette se comporte comme un clavier qui tape le
 * code puis « Entrée ». Le champ garde le focus et se vide après chaque code,
 * pour enchaîner les colis sans toucher l'écran. Jamais désactivé.
 */
export function ScanField({ onCode, autoFocus = true, onCamera, cameraTestID, focusToken }: ScanFieldProps) {
  const [value, setValue] = useState('')
  // La douchette écrit sans clavier à l'écran : il ne s'ouvre que si l'on touche le champ pour saisir un code à la main.
  const [typing, setTyping] = useState(false)
  const input = useRef<TextInputInstance>(null)
  const seen = useRef(focusToken)

  useEffect(() => {
    if (focusToken === seen.current) return undefined
    seen.current = focusToken
    const timer = setTimeout(() => input.current?.focus(), AFTER_SHEET_MS)
    return () => clearTimeout(timer)
  }, [focusToken])

  return (
    <TextField
      ref={input}
      label={fr.receptions.scan}
      icon="barcode"
      trailing={onCamera ? <IconButton icon="camera" accessibilityLabel={fr.receptions.scanCamera} onPress={onCamera} testID={cameraTestID} /> : undefined}
      value={value}
      onChangeText={setValue}
      autoFocus={autoFocus}
      showSoftInputOnFocus={typing}
      onPressIn={() => setTyping(true)}
      onBlur={() => setTyping(false)}
      autoCapitalize="characters"
      autoCorrect={false}
      submitBehavior="submit"
      returnKeyType="done"
      onSubmitEditing={() => {
        const code = value.trim()
        setValue('')
        input.current?.focus()
        if (code !== '') onCode(code, typing ? 'manual' : 'scanner')
      }}
      testID="scan-field"
    />
  )
}

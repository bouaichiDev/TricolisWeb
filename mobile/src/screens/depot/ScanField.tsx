import { useRef, useState } from 'react'
import type { TextInputInstance } from 'react-native'

import { fr } from '@/i18n/fr'
import { TextField } from '@/ui'

/**
 * Le champ de scan : une douchette se comporte comme un clavier qui tape le
 * code puis « Entrée ». Le champ garde le focus et se vide après chaque code,
 * pour enchaîner les colis sans toucher l'écran. Jamais désactivé.
 */
export function ScanField({ onCode, autoFocus = true }: { onCode: (code: string) => void; autoFocus?: boolean }) {
  const [value, setValue] = useState('')
  const input = useRef<TextInputInstance>(null)

  return (
    <TextField
      ref={input}
      label={fr.receptions.scan}
      icon="barcode"
      value={value}
      onChangeText={setValue}
      autoFocus={autoFocus}
      autoCapitalize="characters"
      autoCorrect={false}
      submitBehavior="submit"
      returnKeyType="done"
      onSubmitEditing={() => {
        const code = value.trim()
        setValue('')
        input.current?.focus()
        if (code !== '') onCode(code)
      }}
      testID="scan-field"
    />
  )
}

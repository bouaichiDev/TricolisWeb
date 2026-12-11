import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

interface ScanInputProps {
  onScan: (barcode: string) => void
  /** Un constat part : le scan suivant attend, sans que le champ perde le focus. */
  busy?: boolean
}

/**
 * Saisie d'un code-barres : douchette (clavier) ou frappe, validée par Entrée.
 *
 * Le champ n'est jamais désactivé : un champ désactivé perd le focus, et les
 * frappes de la douchette suivante partiraient dans le vide. Le même code
 * rescanné aussitôt est ignoré : une douchette qui « rebondit » n'envoie pas
 * deux constats.
 */
export function ScanInput({ onScan, busy = false }: ScanInputProps) {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const last = useRef<{ code: string; at: number } | null>(null)

  const submit = () => {
    const code = value.trim()

    if (busy) return
    setValue('')
    if (code === '') return
    if (last.current !== null && last.current.code === code && Date.now() - last.current.at < 1500) return

    last.current = { code, at: Date.now() }
    onScan(code)
  }

  return (
    <div className="grid max-w-md gap-1.5">
      <Label htmlFor="reception-scan">{t('receptions.scan.label')}</Label>
      <Input
        id="reception-scan"
        value={value}
        autoFocus
        autoComplete="off"
        aria-busy={busy}
        placeholder={t('receptions.scan.placeholder')}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            submit()
          }
        }}
      />
    </div>
  )
}

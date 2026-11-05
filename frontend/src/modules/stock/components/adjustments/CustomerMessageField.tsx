import { useTranslation } from 'react-i18next'

import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'

/** Même borne que les requêtes d'approbation et de refus. */
const MAX_MESSAGE = 1000

interface CustomerMessageFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
}

/** Le seul texte qui sorte au portail, écrit pour le client, facultatif et distinct du commentaire interne. */
export function CustomerMessageField({ id, value, onChange }: CustomerMessageFieldProps) {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{t('stock.adjustments.customerMessage')}</Label>
      <Textarea id={id} value={value} maxLength={MAX_MESSAGE} onChange={(event) => onChange(event.target.value)} />
      <p className="text-xs text-muted-foreground">{t('stock.adjustments.customerMessageHint')}</p>
    </div>
  )
}

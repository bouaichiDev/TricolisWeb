import { AlertTriangle } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'

interface ExceptionalNoticeProps {
  reason: string
  onReasonChange: (reason: string) => void
}

/**
 * L'avertissement commun aux créations exceptionnelles, et leur motif obligatoire.
 * Les imports créent normalement réceptions et colis : ce geste reste l'exception.
 */
export function ExceptionalNotice({ reason, onReasonChange }: ExceptionalNoticeProps) {
  const { t } = useTranslation()
  const id = useId()

  return (
    <>
      <Alert variant="destructive">
        <AlertTriangle aria-hidden />
        <AlertTitle>{t('receptions.exceptional.warningTitle')}</AlertTitle>
        <AlertDescription>{t('receptions.exceptional.warning')}</AlertDescription>
      </Alert>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>
          {t('receptions.exceptional.reason')}
          <span className="text-destructive"> *</span>
        </Label>
        <Textarea id={id} value={reason} maxLength={1000} required onChange={(event) => onReasonChange(event.target.value)} />
      </div>
    </>
  )
}

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'

import type { CheckPayload, ReceptionPackage } from '../types/reception'

type Choice = 'intact' | 'damaged' | 'missing'

interface CheckPackageDialogProps {
  link: ReceptionPackage | null
  isPending: boolean
  onClose: () => void
  onSubmit: (payload: CheckPayload) => void
}

/**
 * Constat détaillé d'un colis : reçu intact, reçu endommagé (commentaire
 * obligatoire) ou manquant. La version vue est envoyée : si un autre agent a
 * constaté entre-temps, le serveur refuse au lieu d'écraser.
 */
export function CheckPackageDialog({ link, isPending, onClose, onSubmit }: CheckPackageDialogProps) {
  const { t } = useTranslation()
  const [choice, setChoice] = useState<Choice>('intact')
  const [comment, setComment] = useState('')

  if (link === null) return null

  const payload = (): CheckPayload => ({
    receptionPackageId: link.id,
    presence: choice === 'missing' ? 'missing' : 'received',
    condition: choice === 'missing' ? 'unknown' : choice,
    comment: comment.trim() === '' ? null : comment.trim(),
    expectedVersion: link.version,
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('receptions.check.title', { barcode: link.barcode ?? link.reference ?? '' })}</DialogTitle>
          <DialogDescription>{t('receptions.check.description')}</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          {(['intact', 'damaged', 'missing'] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="check-choice" value={value} checked={choice === value} onChange={() => setChoice(value)} />
              {t(`receptions.check.${value}`)}
            </label>
          ))}
        </fieldset>
        <div className="grid gap-1.5">
          <Label htmlFor="check-comment">{t('receptions.check.comment')}</Label>
          <Textarea id="check-comment" value={comment} maxLength={500} onChange={(event) => setComment(event.target.value)} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            type="button"
            disabled={isPending || (choice === 'damaged' && comment.trim() === '')}
            onClick={() => onSubmit(payload())}
          >
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

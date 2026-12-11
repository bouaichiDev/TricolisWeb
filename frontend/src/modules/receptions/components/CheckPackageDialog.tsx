import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'

import { useDamageCauses } from '../hooks/useReceptions'
import type { CheckPayload, ReceptionPackage } from '../types/reception'

type Choice = 'intact' | 'damaged' | 'refused' | 'missing'

interface CheckPackageDialogProps {
  link: ReceptionPackage | null
  /** Droit `receptions.refuse` : propose le refus, motif écrit obligatoire. */
  canRefuse?: boolean
  isPending: boolean
  onClose: () => void
  onSubmit: (payload: CheckPayload) => void
}

/**
 * Constat détaillé d'un colis : reçu intact, reçu endommagé (cause codée, comme sur l'application ;
 * commentaire exigé pour « Autre » ou sans référentiel) ou manquant. Un constat endommagé ouvre une
 * anomalie côté serveur. Refusé (droit `receptions.refuse`) : motif obligatoire, le colis n'entre pas
 * au dépôt. La version vue est envoyée : si un autre agent a constaté entre-temps, le
 * serveur refuse au lieu d'écraser.
 */
export function CheckPackageDialog({ link, canRefuse = false, isPending, onClose, onSubmit }: CheckPackageDialogProps) {
  const { t } = useTranslation()
  const causes = useDamageCauses().data ?? []
  const [choice, setChoice] = useState<Choice>('intact')
  const [cause, setCause] = useState('')
  const [comment, setComment] = useState('')

  if (link === null) return null

  const damaged = choice === 'damaged'
  const chosen = causes.find((item) => item.code === cause)
  const needsComment = damaged && (causes.length === 0 || chosen?.requiresComment === true)
  const refused = choice === 'refused'
  const ready = refused ? comment.trim().length >= 3 : !damaged || ((causes.length === 0 || chosen !== undefined) && (!needsComment || comment.trim() !== ''))

  const payload = (): CheckPayload => ({
    receptionPackageId: link.id,
    presence: choice === 'missing' ? 'missing' : 'received',
    condition: choice === 'missing' ? 'unknown' : choice,
    comment: comment.trim() === '' ? null : comment.trim(),
    ...(damaged && chosen ? { causeCode: chosen.code } : {}),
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
          {(['intact', 'damaged', ...(canRefuse ? ['refused' as const] : []), 'missing'] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="check-choice" value={value} checked={choice === value} onChange={() => setChoice(value)} />
              {t(`receptions.check.${value}`)}
            </label>
          ))}
        </fieldset>
        {damaged && causes.length > 0 ? (
          <div className="grid gap-1.5">
            <Label htmlFor="check-cause">{t('receptions.check.cause')}</Label>
            <select id="check-cause" className="h-9 rounded-md border bg-background px-3 text-sm" value={cause} onChange={(event) => setCause(event.target.value)}>
              <option value="">{t('receptions.check.causePlaceholder')}</option>
              {causes.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">{t('receptions.check.anomalyHint')}</p>
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <Label htmlFor="check-comment">{refused ? t('receptions.check.refusalReason') : needsComment ? t('receptions.check.commentRequired') : t('receptions.check.comment')}</Label>
          <Textarea id="check-comment" value={comment} maxLength={500} onChange={(event) => setComment(event.target.value)} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="button" disabled={isPending || !ready} onClick={() => onSubmit(payload())}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

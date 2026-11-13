import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'

interface CloseReceptionDialogProps {
  open: boolean
  pending: number
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (partial: boolean, reason: string | null) => void
}

/**
 * Clôturer fige les constats ; ce n'est pas une entrée en stock. S'il reste des colis non constatés,
 * la clôture est explicitement partielle et **motivée** (le serveur l'exige, droit `receptions.close_partial`).
 */
export function CloseReceptionDialog({ open, pending, isPending, onOpenChange, onConfirm }: CloseReceptionDialogProps) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const partial = pending > 0
  const ready = !partial || reason.trim().length >= 3

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('receptions.close.title')}</DialogTitle>
          <DialogDescription>{partial ? t('receptions.close.partial', { count: pending }) : t('receptions.close.complete')}</DialogDescription>
        </DialogHeader>
        {partial ? (
          <div className="grid gap-1.5">
            <Label htmlFor="close-reason">{t('receptions.close.reason')}</Label>
            <Textarea id="close-reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="button" disabled={isPending || !ready} onClick={() => onConfirm(partial, partial ? reason.trim() : null)}>
            {partial ? t('receptions.close.confirmPartial') : t('receptions.close.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

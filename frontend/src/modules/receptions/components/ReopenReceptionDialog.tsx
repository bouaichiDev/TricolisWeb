import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'

interface ReopenReceptionDialogProps {
  open: boolean
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (reason: string) => void
}

/** Rouvrir une réception clôturée pour corriger un constat : le motif est audité. */
export function ReopenReceptionDialog({ open, isPending, onOpenChange, onConfirm }: ReopenReceptionDialogProps) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('receptions.reopen.title')}</DialogTitle>
          <DialogDescription>{t('receptions.reopen.description')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="reopen-reason">{t('receptions.reopen.reason')}</Label>
          <Textarea id="reopen-reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="button" disabled={isPending || reason.trim().length < 3} onClick={() => onConfirm(reason.trim())}>
            {t('receptions.reopen.action')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

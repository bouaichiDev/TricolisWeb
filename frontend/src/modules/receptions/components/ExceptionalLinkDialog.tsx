import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import type { ExceptionalLinkPayload } from '../types/exceptional'
import { reasonIsValid } from '../utils/exceptionalReason'
import type { ReportedUnknown } from './ExceptionalPackageDialog'
import { ExceptionalNotice } from './ExceptionalNotice'

interface ExceptionalLinkDialogProps {
  open: boolean
  reported: ReportedUnknown | null
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: ExceptionalLinkPayload) => void
}

/**
 * Associer à la réception un colis qui existe déjà (même client), hors import :
 * colis importé sans la bonne réception, ou colis inconnu identifié ensuite.
 */
export function ExceptionalLinkDialog({ open, reported, isPending, onOpenChange, onSubmit }: ExceptionalLinkDialogProps) {
  const { t } = useTranslation()
  const [barcode, setBarcode] = useState(reported?.code ?? '')
  const [reason, setReason] = useState('')
  const valid = barcode.trim() !== '' && reasonIsValid(reason)

  const submit = () =>
    onSubmit({
      packageBarcode: barcode.trim(),
      reason: reason.trim(),
      ...(reported ? { receptionExceptionId: reported.exceptionId } : {}),
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('receptions.exceptional.linkTitle')}</DialogTitle>
          <DialogDescription>{t('receptions.exceptional.linkDescription')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <ExceptionalNotice reason={reason} onReasonChange={setReason} />
          <div className="grid gap-1.5">
            <Label htmlFor="exceptional-link-barcode">{t('receptions.packages.barcode')}</Label>
            <Input id="exceptional-link-barcode" value={barcode} readOnly={reported !== null} maxLength={128} onChange={(event) => setBarcode(event.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="button" disabled={isPending || !valid} onClick={submit}>{t('receptions.exceptional.link')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

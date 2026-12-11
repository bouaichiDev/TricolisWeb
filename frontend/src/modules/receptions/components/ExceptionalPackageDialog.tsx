import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import { useCustomerOrderOptions } from '../hooks/useExceptionalCreations'
import type { ExceptionalPackagePayload } from '../types/exceptional'
import { reasonIsValid } from '../utils/exceptionalReason'
import { ExceptionalNotice } from './ExceptionalNotice'

/** Ce que le dialogue reçoit d'un colis inconnu signalé : son code et son identifiant. */
export interface ReportedUnknown {
  code: string
  exceptionId: string
}

interface ExceptionalPackageDialogProps {
  open: boolean
  customerId: string | undefined
  reported: ReportedUnknown | null
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: ExceptionalPackagePayload) => void
}

/**
 * Créer un colis physique sans fiche, dans une commande existante du client de la
 * réception. Ouvert depuis un colis inconnu signalé, le code est repris et figé :
 * le signalement est traité en même temps.
 */
export function ExceptionalPackageDialog({ open, customerId, reported, isPending, onOpenChange, onSubmit }: ExceptionalPackageDialogProps) {
  const { t } = useTranslation()
  const [barcode, setBarcode] = useState(reported?.code ?? '')
  const [search, setSearch] = useState('')
  const [orderId, setOrderId] = useState('')
  const [description, setDescription] = useState('')
  const [reason, setReason] = useState('')
  const orders = useCustomerOrderOptions(open ? customerId : undefined, search)
  const valid = barcode.trim() !== '' && orderId !== '' && reasonIsValid(reason)

  const submit = () =>
    onSubmit({
      orderId,
      barcode: barcode.trim(),
      reason: reason.trim(),
      ...(description.trim() !== '' ? { description: description.trim() } : {}),
      ...(reported ? { receptionExceptionId: reported.exceptionId } : {}),
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('receptions.exceptional.packageTitle')}</DialogTitle>
          <DialogDescription>{t('receptions.exceptional.packageDescription')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <ExceptionalNotice reason={reason} onReasonChange={setReason} />
          <div className="grid gap-1.5">
            <Label htmlFor="exceptional-barcode">{t('receptions.packages.barcode')}</Label>
            <Input id="exceptional-barcode" value={barcode} readOnly={reported !== null} maxLength={128} onChange={(event) => setBarcode(event.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="exceptional-order-search">{t('receptions.exceptional.orderSearch')}</Label>
            <Input id="exceptional-order-search" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <AsyncSelect
            label={t('receptions.exceptional.order')}
            value={orderId}
            onChange={setOrderId}
            options={orders.options}
            isLoading={orders.isLoading}
            required
            description={t('receptions.exceptional.orderHint')}
          />
          <div className="grid gap-1.5">
            <Label htmlFor="exceptional-description">{t('receptions.exceptional.description')}</Label>
            <Input id="exceptional-description" value={description} maxLength={255} onChange={(event) => setDescription(event.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="button" disabled={isPending || !valid} onClick={submit}>{t('receptions.exceptional.createPackage')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

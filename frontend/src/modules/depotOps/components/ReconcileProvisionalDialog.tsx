import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ordersApi } from '@/modules/orders/api/orders.api'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { usePermission } from '@/shared/hooks/usePermission'

import type { ProvisionalPackage, ReconcileInput } from '../api/provisional.api'

interface Props {
  provisional: ProvisionalPackage | null
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (input: ReconcileInput) => void
}

/**
 * Rapprocher un colis sans fiche : d'un colis déclaré (sa référence ou un code associé, résolu comme un scan), ou par
 * création dans une commande existante du client. La création demande `packages.create_exceptional` et une réception
 * connue ; aucun colis n'est jamais choisi d'office.
 */
export function ReconcileProvisionalDialog({ provisional, isPending, onOpenChange, onSubmit }: Props) {
  const { t } = useTranslation()
  const canCreate = usePermission('packages.create_exceptional')
  const [mode, setMode] = useState<'existing' | 'create'>('existing')
  const [packageCode, setPackageCode] = useState('')
  const [orderId, setOrderId] = useState('')
  const customerId = provisional?.customer?.id
  const orders = useQuery({
    queryKey: ['provisional-orders', customerId],
    queryFn: () => ordersApi.list({ page: 1, perPage: 50, customerId }),
    enabled: mode === 'create' && customerId !== undefined,
  })
  const creatable = canCreate && provisional?.reception != null && customerId !== undefined
  const valid = mode === 'existing' ? packageCode.trim() !== '' : creatable && orderId !== ''
  const submit = () => {
    if (provisional === null || !valid) return
    onSubmit(mode === 'existing' ? { mode, packageCode: packageCode.trim() } : { mode, receptionId: provisional.reception!.id, orderId })
  }

  return (
    <Dialog open={provisional !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('depotOps.provisional.reconcileTitle', { code: provisional?.barcode ?? '' })}</DialogTitle>
          <DialogDescription>{t('depotOps.provisional.reconcileHelp')}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2" role="radiogroup" aria-label={t('depotOps.provisional.mode')}>
          {(['existing', 'create'] as const).map((value) => (
            <Button key={value} type="button" role="radio" aria-checked={mode === value} variant={mode === value ? 'default' : 'outline'} disabled={value === 'create' && !creatable} onClick={() => setMode(value)}>
              {t(`depotOps.provisional.modes.${value}`)}
            </Button>
          ))}
        </div>
        {!creatable ? <p className="text-sm text-muted-foreground">{t(canCreate ? 'depotOps.provisional.createNeedsReception' : 'depotOps.provisional.createForbidden')}</p> : null}
        {mode === 'existing' ? (
          <div className="grid gap-1.5">
            <Label htmlFor="reconcile-code">{t('depotOps.provisional.packageCode')}</Label>
            <Input id="reconcile-code" value={packageCode} maxLength={128} onChange={(event) => setPackageCode(event.target.value)} />
          </div>
        ) : (
          <AsyncSelect
            label={t('depotOps.provisional.order')}
            value={orderId}
            onChange={setOrderId}
            isLoading={orders.isPending}
            required
            options={(orders.data?.data ?? []).map((order) => ({ value: order.id, label: order.orderNumber, hint: order.externalReference ?? undefined }))}
          />
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button disabled={!valid || isPending} onClick={submit}>{t('depotOps.provisional.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

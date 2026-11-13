import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAgencyOptions, useCustomerOptions, useDepotOptions } from '@/modules/orders/hooks/useOrderScope'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import type { ExceptionalReceptionPayload, IncomingTransport } from '../types/exceptional'
import { reasonIsValid } from '../utils/exceptionalReason'
import { ExceptionalNotice } from './ExceptionalNotice'

interface ExceptionalReceptionDialogProps {
  open: boolean
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: ExceptionalReceptionPayload) => void
}

function TextInput({ label, value, maxLength, onChange }: { label: string; value: string; maxLength: number; onChange: (value: string) => void }) {
  const id = useId()

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

/**
 * Réception exceptionnelle, pour un transport non annoncé : client et dépôt
 * existants, numéro facultatif (généré sinon), transport entrant, motif obligatoire.
 */
export function ExceptionalReceptionDialog({ open, isPending, onOpenChange, onSubmit }: ExceptionalReceptionDialogProps) {
  const { t } = useTranslation()
  const [customerId, setCustomerId] = useState('')
  const [agencyId, setAgencyId] = useState('')
  const [depotId, setDepotId] = useState('')
  const [number, setNumber] = useState('')
  const [transport, setTransport] = useState<Required<IncomingTransport>>({ truckPlate: '', driverName: '', carrier: '' })
  const [reason, setReason] = useState('')
  const customers = useCustomerOptions('')
  const agencies = useAgencyOptions()
  const depots = useDepotOptions(agencyId)
  const valid = customerId !== '' && depotId !== '' && reasonIsValid(reason)
  const setField = (field: keyof IncomingTransport) => (value: string) => setTransport((current) => ({ ...current, [field]: value }))

  const submit = () => {
    const filled = Object.fromEntries(Object.entries(transport).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value !== ''))
    onSubmit({
      customerId,
      depotId,
      reason: reason.trim(),
      ...(number.trim() !== '' ? { externalNumber: number.trim() } : {}),
      ...(Object.keys(filled).length > 0 ? { incomingTransport: filled } : {}),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('receptions.exceptional.receptionTitle')}</DialogTitle>
          <DialogDescription>{t('receptions.exceptional.receptionDescription')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <ExceptionalNotice reason={reason} onReasonChange={setReason} />
          <AsyncSelect label={t('receptions.fields.customer')} value={customerId} onChange={setCustomerId} options={customers.options} isLoading={customers.isLoading} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <AsyncSelect
              label={t('receptions.exceptional.agency')}
              value={agencyId}
              onChange={(next) => { setAgencyId(next); setDepotId('') }}
              options={agencies.options}
              isLoading={agencies.isLoading}
              required
            />
            <AsyncSelect
              label={t('receptions.fields.depot')}
              value={depotId}
              onChange={setDepotId}
              options={depots.options}
              isLoading={depots.isLoading}
              disabled={agencyId === ''}
              description={agencyId === '' ? t('receptions.exceptional.agencyFirst') : undefined}
              required
            />
          </div>
          <TextInput label={t('receptions.exceptional.number')} value={number} maxLength={64} onChange={setNumber} />
          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="mb-2 text-sm font-medium">{t('receptions.exceptional.transport')}</legend>
            <TextInput label={t('receptions.exceptional.truckPlate')} value={transport.truckPlate} maxLength={32} onChange={setField('truckPlate')} />
            <TextInput label={t('receptions.exceptional.driverName')} value={transport.driverName} maxLength={120} onChange={setField('driverName')} />
            <TextInput label={t('receptions.exceptional.carrier')} value={transport.carrier} maxLength={120} onChange={setField('carrier')} />
          </fieldset>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="button" disabled={isPending || !valid} onClick={submit}>{t('receptions.exceptional.createReception')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

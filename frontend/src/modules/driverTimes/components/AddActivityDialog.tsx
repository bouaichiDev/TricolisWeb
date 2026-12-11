import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { SelectField } from '@/shared/components/form/SelectField'
import { TextField } from '@/shared/components/form/TextField'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useAddActivity } from '../hooks/useDriverTimes'
import { useDriverOptions } from '../hooks/useDriverTimeOptions'
import { ADD_ACTIVITY_DEFAULTS, addActivitySchema, toActivityPeriod, type AddActivityValues } from '../schemas/driverTimeForm'
import type { DriverTimesSettings } from '../types/driverTime'
import { ReasonField } from './ReasonField'

interface AddActivityDialogProps {
  open: boolean
  settings?: DriverTimesSettings
  onOpenChange: (open: boolean) => void
}

/**
 * Ajouter une activité que le chauffeur n'a pas déclarée, avec un motif. Ses heures
 * font foi, et l'audit la retient. Les types viennent des réglages servis.
 */
export function AddActivityDialog({ open, settings, onOpenChange }: AddActivityDialogProps) {
  const { t } = useTranslation()
  const add = useAddActivity()
  const drivers = useDriverOptions()
  const form = useForm<AddActivityValues>({ resolver: zodResolver(addActivitySchema), defaultValues: ADD_ACTIVITY_DEFAULTS })
  const { formError, handleError, clearError } = useApiFormError(form)

  const close = (next: boolean) => {
    if (!next) {
      form.reset(ADD_ACTIVITY_DEFAULTS)
      clearError()
    }
    onOpenChange(next)
  }

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await add.mutateAsync({ driverId: values.driverId, type: values.type, ...toActivityPeriod(values) })
      close(false)
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('driverTimes.form.addTitle')}</DialogTitle>
          <DialogDescription>{t('driverTimes.form.addHint')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <SelectField form={form} name="driverId" label={t('driverTimes.form.driver')} options={drivers.options} required />
          {drivers.truncated ? <p role="status" className="text-xs text-warning">{t('driverTimes.filters.truncated', { label: t('driverTimes.form.driver'), shown: drivers.truncated.shown, total: drivers.truncated.total })}</p> : null}
          <SelectField
            form={form}
            name="type"
            label={t('driverTimes.form.type')}
            options={(settings?.types ?? []).map((type) => ({ value: type.code, label: type.label }))}
            required
          />
          <TextField form={form} name="startedAt" type="datetime-local" label={t('driverTimes.form.startedAt')} required />
          <TextField form={form} name="endedAt" type="datetime-local" label={t('driverTimes.form.endedAt')} description={t('driverTimes.form.endedAtHint')} />
          <ReasonField form={form} name="reason" />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={add.isPending}>{t('driverTimes.form.addSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

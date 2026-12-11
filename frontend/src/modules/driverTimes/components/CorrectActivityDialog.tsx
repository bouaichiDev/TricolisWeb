import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { TextField } from '@/shared/components/form/TextField'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useCorrectActivity } from '../hooks/useDriverTimes'
import { correctActivitySchema, toActivityPeriod, type CorrectActivityValues } from '../schemas/driverTimeForm'
import type { DriverTimeRow } from '../types/driverTime'
import { toLocalInput } from '../utils/driverTimeFormat'
import { ReasonField } from './ReasonField'

interface CorrectActivityDialogProps {
  row: DriverTimeRow
  typeLabel: string
  onClose: () => void
  onCorrected: (row: DriverTimeRow) => void
}

/**
 * Corriger les heures d'une activité, pré-remplies de ses heures officielles. Le
 * motif est obligatoire ; le serveur garde les anciennes valeurs à l'audit et refuse
 * un chevauchement ou une heure à venir : ses refus se posent sur les champs.
 */
export function CorrectActivityDialog({ row, typeLabel, onClose, onCorrected }: CorrectActivityDialogProps) {
  const { t } = useTranslation()
  const correct = useCorrectActivity()
  const form = useForm<CorrectActivityValues>({
    resolver: zodResolver(correctActivitySchema),
    defaultValues: { startedAt: toLocalInput(row.officialStart), endedAt: toLocalInput(row.officialEnd), reason: '' },
  })
  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      const corrected = await correct.mutateAsync({ id: row.id, ...toActivityPeriod(values) })
      onCorrected(corrected)
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('driverTimes.form.correctTitle', { type: typeLabel.toLowerCase(), driver: row.driverName ?? row.driverCode ?? '' })}</DialogTitle>
          <DialogDescription>{t('driverTimes.form.correctHint')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <TextField form={form} name="startedAt" type="datetime-local" label={t('driverTimes.form.startedAt')} required />
          <TextField form={form} name="endedAt" type="datetime-local" label={t('driverTimes.form.endedAt')} description={t('driverTimes.form.endedAtHint')} />
          <ReasonField form={form} name="reason" />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={correct.isPending}>{t('driverTimes.form.correctSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

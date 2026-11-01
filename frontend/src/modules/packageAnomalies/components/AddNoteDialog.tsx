import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useAddAnomalyNote } from '../hooks/usePackageAnomalies'
import { noteSchema, type NoteValues } from '../schemas/packageAnomalyForm'
import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { AnomalyTextArea } from './AnomalyTextArea'

/** Une note d'enquête. La première fait passer l'anomalie en enquête : le serveur le décide. */
export function AddNoteDialog({ anomaly, onClose }: { anomaly: PackageAnomalyDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const add = useAddAnomalyNote(anomaly.id)
  const form = useForm<NoteValues>({ resolver: zodResolver(noteSchema), defaultValues: { note: '' } })
  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await add.mutateAsync({ note: values.note.trim(), version: anomaly.version })
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('packageAnomalies.actions.note')}</DialogTitle>
          <DialogDescription>{t('packageAnomalies.form.noteHint')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <AnomalyTextArea form={form} name="note" label={t('packageAnomalies.form.note')} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={add.isPending}>{t('packageAnomalies.form.noteSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

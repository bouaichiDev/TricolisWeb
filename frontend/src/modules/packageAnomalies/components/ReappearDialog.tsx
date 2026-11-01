import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useOpenAnomaly } from '../hooks/usePackageAnomalies'
import { regularizeSchema, type RegularizeValues } from '../schemas/packageAnomalyForm'
import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { AnomalyTextArea } from './AnomalyTextArea'

const REAPPEARED = 'reappeared'

/**
 * Un colis régularisé est revenu, sans ligne que le dépôt pourrait confirmer : le responsable ouvre
 * l'anomalie « réapparu », puis le confirme retrouvé, ce qui lève la retenue. Le stock comptable n'y gagne rien.
 */
export function ReappearDialog({ anomaly, onClose }: { anomaly: PackageAnomalyDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const open = useOpenAnomaly()
  const form = useForm<RegularizeValues>({ resolver: zodResolver(regularizeSchema), defaultValues: { reason: '' } })
  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      const reappeared = await open.mutateAsync({ packageId: anomaly.package?.id ?? '', type: REAPPEARED, reason: values.reason.trim() })
      onClose()
      void navigate(`/package-anomalies/${reappeared.id}`)
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('packageAnomalies.form.reappearTitle')}</DialogTitle>
          <DialogDescription>{t('packageAnomalies.form.reappearHint')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <AnomalyTextArea form={form} name="reason" label={t('packageAnomalies.form.reason')} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={open.isPending}>{t('packageAnomalies.form.reappearSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

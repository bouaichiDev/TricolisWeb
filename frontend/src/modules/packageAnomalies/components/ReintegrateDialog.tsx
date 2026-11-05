import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useAnomalyLocations, useReintegrateAnomaly } from '../hooks/usePackageAnomalies'
import { reintegrateSchema, type ReintegrateValues } from '../schemas/packageAnomalyForm'
import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { AnomalyTextArea } from './AnomalyTextArea'

/**
 * Le colis retrouvé rentre au stock comptable : motif et emplacement obligatoires, un mouvement d'entrée par
 * article, dit avant le geste. Le serveur refuse de le faire deux fois, et l'audit retient les anciens et nouveaux soldes.
 */
export function ReintegrateDialog({ anomaly, onClose }: { anomaly: PackageAnomalyDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const reintegrate = useReintegrateAnomaly(anomaly.id)
  const locations = useAnomalyLocations(anomaly.id, true)
  const form = useForm<ReintegrateValues>({ resolver: zodResolver(reintegrateSchema), defaultValues: { reason: '', stockLocationId: anomaly.stockLocation?.id ?? '' } })
  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await reintegrate.mutateAsync({ reason: values.reason.trim(), stockLocationId: values.stockLocationId, version: anomaly.version })
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('packageAnomalies.form.reintegrateTitle')}</DialogTitle>
          <DialogDescription>{t('packageAnomalies.form.reintegrateHint')}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-1 text-sm">
          {anomaly.reintegration.articles.map((article) => (
            <li key={article.stockItemId}>{t('packageAnomalies.reintegration.articleLine', { article: article.articleCode ?? article.description, quantity: article.quantity })}</li>
          ))}
        </ul>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <AnomalyTextArea form={form} name="reason" label={t('packageAnomalies.form.reason')} />
          <Controller
            control={form.control}
            name="stockLocationId"
            render={({ field, fieldState }) => (
              <AsyncSelect
                label={t('packageAnomalies.form.location')}
                value={field.value}
                onChange={field.onChange}
                isLoading={locations.isPending}
                options={(locations.data ?? []).map((location) => ({ value: location.id, label: location.code }))}
                error={fieldState.error?.message ? t(fieldState.error.message) : undefined}
              />
            )}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={reintegrate.isPending}>{t('packageAnomalies.form.reintegrateSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

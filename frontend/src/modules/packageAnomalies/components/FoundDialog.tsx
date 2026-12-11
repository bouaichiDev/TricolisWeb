import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useAnomalyLocations, useConfirmAnomalyFound } from '../hooks/usePackageAnomalies'
import { foundSchema, type FoundValues } from '../schemas/packageAnomalyForm'
import type { PackageAnomalyDetail, PackageAnomalySettings } from '../types/packageAnomaly'
import { AnomalyTextArea } from './AnomalyTextArea'

const NONE = 'none'

interface FoundDialogProps {
  anomaly: PackageAnomalyDetail
  settings?: PackageAnomalySettings
  onClose: () => void
}

/**
 * Le colis est retrouvé : un motif, et s'il le faut l'emplacement où il est rangé et l'état constaté,
 * toujours gardé à l'audit. Le serveur passe par la confirmation du dépôt quand la ligne est encore
 * attendue au retour : là seulement, un état abîmé ouvre une anomalie « endommagé ». Ce qu'une correction
 * approuvée a déjà retiré du solde reste retiré : le dialogue le dit, rien n'est recrédité d'office.
 */
export function FoundDialog({ anomaly, settings, onClose }: FoundDialogProps) {
  const { t } = useTranslation()
  const found = useConfirmAnomalyFound(anomaly.id)
  const locations = useAnomalyLocations(anomaly.id, true)
  const form = useForm<FoundValues>({ resolver: zodResolver(foundSchema), defaultValues: { reason: '', stockLocationId: NONE, condition: NONE } })
  const { formError, handleError, clearError } = useApiFormError(form)
  const none = { value: NONE, label: t('packageAnomalies.form.notSpecified') }

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await found.mutateAsync({
        reason: values.reason.trim(),
        stockLocationId: values.stockLocationId === NONE ? null : values.stockLocationId,
        condition: values.condition === NONE ? null : values.condition,
        version: anomaly.version,
      })
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('packageAnomalies.form.foundTitle')}</DialogTitle>
          <DialogDescription>{t('packageAnomalies.form.foundHint')}</DialogDescription>
        </DialogHeader>
        {anomaly.approvedRegularization.length > 0 ? (
          <Alert role="alert">
            <AlertDescription className="flex flex-col gap-1">
              <span>{t('packageAnomalies.form.foundApproved')}</span>
              <ul>
                {anomaly.approvedRegularization.map((article) => (
                  <li key={article.stockItemId}>{t('packageAnomalies.form.foundApprovedLine', { article: article.articleCode ?? article.description, quantity: article.quantity })}</li>
                ))}
              </ul>
              <span>{t('packageAnomalies.form.foundNotRecredited')}</span>
            </AlertDescription>
          </Alert>
        ) : null}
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
                options={[none, ...(locations.data ?? []).map((location) => ({ value: location.id, label: location.code }))]}
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={form.control}
            name="condition"
            render={({ field, fieldState }) => (
              <AsyncSelect
                label={t('packageAnomalies.form.condition')}
                value={field.value}
                onChange={field.onChange}
                options={[none, ...(settings?.conditions ?? []).map((condition) => ({ value: condition.code, label: condition.label }))]}
                error={fieldState.error?.message}
              />
            )}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={found.isPending}>{t('packageAnomalies.form.foundSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

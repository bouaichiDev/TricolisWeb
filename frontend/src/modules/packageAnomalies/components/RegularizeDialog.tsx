import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useRegularizeAnomaly } from '../hooks/usePackageAnomalies'
import { regularizeSchema, type RegularizeValues } from '../schemas/packageAnomalyForm'
import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { AnomalyTextArea } from './AnomalyTextArea'

/**
 * La décision de régulariser, après avoir dit ce qu'elle fera, article par article : c'est le serveur
 * qui le dit (`regularizeEffect`), par les règles du geste lui-même. `request` : une demande de correction
 * part en validation, le stock ne change qu'à son approbation. `final` : il n'y a rien à corriger, la
 * décision est définitive. Un refus se lit avant de décider. Le serveur revérifie.
 */
export function RegularizeDialog({ anomaly, onClose }: { anomaly: PackageAnomalyDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const regularize = useRegularizeAnomaly(anomaly.id)
  const form = useForm<RegularizeValues>({ resolver: zodResolver(regularizeSchema), defaultValues: { reason: '' } })
  const { formError, handleError, clearError } = useApiFormError(form)
  const effect = anomaly.regularizeEffect

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await regularize.mutateAsync({ reason: values.reason.trim(), version: anomaly.version })
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('packageAnomalies.form.regularizeTitle')}</DialogTitle>
          <DialogDescription>{t('packageAnomalies.form.regularizeHint')}</DialogDescription>
        </DialogHeader>
        <Alert>
          <AlertDescription className="flex flex-col gap-1">
            <span>{t(effect?.outcome === 'request' ? 'packageAnomalies.form.regularizeWithStock' : 'packageAnomalies.form.regularizeNoStock')}</span>
            {(effect?.articles ?? []).length > 0 ? (
              <ul>
                {effect?.articles.map((article) => (
                  <li key={article.orderLineId}>{t(`packageAnomalies.form.effect.${article.cause}`, { article: article.articleCode ?? article.name, quantity: article.quantity, onHand: article.onHand, target: article.target })}</li>
                ))}
              </ul>
            ) : null}
          </AlertDescription>
        </Alert>
        {effect?.refusal ? <Alert variant="destructive" role="alert"><AlertDescription>{effect.refusal}</AlertDescription></Alert> : null}
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <AnomalyTextArea form={form} name="reason" label={t('packageAnomalies.form.reason')} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={regularize.isPending || Boolean(effect?.refusal)}>{t('packageAnomalies.form.regularizeSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

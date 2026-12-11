import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { DetailSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { AddNoteDialog } from '../components/AddNoteDialog'
import { AnomalyInvestigation } from '../components/AnomalyInvestigation'
import { AnomalyRegularization } from '../components/AnomalyRegularization'
import { AnomalyReintegration } from '../components/AnomalyReintegration'
import { AnomalyStockSection } from '../components/AnomalyStockSection'
import { AnomalySummary } from '../components/AnomalySummary'
import { AnomalyTimeline } from '../components/AnomalyTimeline'
import { FoundDialog } from '../components/FoundDialog'
import { ReappearDialog } from '../components/ReappearDialog'
import { ReintegrateDialog } from '../components/ReintegrateDialog'
import { RegularizeDialog } from '../components/RegularizeDialog'
import { usePackageAnomaly, usePackageAnomalySettings } from '../hooks/usePackageAnomalies'
import type { AnomalyAction } from '../types/packageAnomaly'

/**
 * Une anomalie : ce qui s'est passé, et séparément le stock disponible, l'anomalie et sa
 * régularisation. Un geste se propose si le serveur dit que l'état le permet
 * (`availableActions`) et si la permission est là. Sans permission, il n'existe pas.
 */
export function PackageAnomalyDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams<{ id: string }>()
  const anomaly = usePackageAnomaly(id)
  const settings = usePackageAnomalySettings()
  const canManage = usePermission('packages.manage_anomalies')
  const canRegularize = usePermission('packages.regularize_anomalies')
  const canReintegrate = usePermission('packages.reintegrate_anomalies')
  const [dialog, setDialog] = useState<AnomalyAction | null>(null)

  if (anomaly.error) return <ErrorState error={anomaly.error} onRetry={() => void anomaly.refetch()} />
  if (anomaly.isPending) return <DetailSkeleton />

  const current = anomaly.data
  const allowed = (action: AnomalyAction) => current.availableActions.includes(action)
  const close = () => setDialog(null)
  const regularizeWaits = canRegularize && !current.status.final && !allowed('regularize')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('packageAnomalies.detailTitle', { barcode: current.package?.barcode ?? current.package?.reference ?? '' })}
        description={current.type.label}
        actions={
          <>
            {canManage && allowed('note') ? <Button variant="outline" onClick={() => setDialog('note')}>{t('packageAnomalies.actions.note')}</Button> : null}
            {canManage && allowed('found') ? <Button variant="outline" onClick={() => setDialog('found')}>{t('packageAnomalies.actions.found')}</Button> : null}
            {canManage && allowed('reappear') ? <Button variant="outline" onClick={() => setDialog('reappear')}>{t('packageAnomalies.actions.reappear')}</Button> : null}
            {canReintegrate && allowed('reintegrate') ? <Button onClick={() => setDialog('reintegrate')}>{t('packageAnomalies.actions.reintegrate')}</Button> : null}
            {canRegularize && !current.status.final ? (
              <Button disabled={!allowed('regularize')} aria-describedby={regularizeWaits ? 'regularize-waits' : undefined} onClick={() => setDialog('regularize')}>
                {t('packageAnomalies.actions.regularize')}
              </Button>
            ) : null}
          </>
        }
      />
      {regularizeWaits ? <p id="regularize-waits" className="text-sm text-muted-foreground">{t('packageAnomalies.regularizeUnavailable')}</p> : null}

      <AnomalySummary anomaly={current} />
      <div className="grid gap-6 lg:grid-cols-2">
        <AnomalyStockSection anomaly={current} />
        <AnomalyRegularization anomaly={current} />
      </div>
      <AnomalyReintegration anomaly={current} />
      <AnomalyInvestigation anomaly={current} />
      <AnomalyTimeline entries={current.history} settings={settings.data} />

      {dialog === 'note' ? <AddNoteDialog anomaly={current} onClose={close} /> : null}
      {dialog === 'found' ? <FoundDialog anomaly={current} settings={settings.data} onClose={close} /> : null}
      {dialog === 'regularize' ? <RegularizeDialog anomaly={current} onClose={close} /> : null}
      {dialog === 'reappear' ? <ReappearDialog anomaly={current} onClose={close} /> : null}
      {dialog === 'reintegrate' ? <ReintegrateDialog anomaly={current} onClose={close} /> : null}
    </div>
  )
}

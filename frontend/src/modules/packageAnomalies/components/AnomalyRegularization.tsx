import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { usePermission } from '@/shared/hooks/usePermission'
import { formatDateTime } from '@/shared/utils/format'

import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { RegionCard } from './RegionCard'

/** Les demandes de correction nées de cette anomalie, et les seuls mouvements qu'elle ait causés. */
export function AnomalyRegularization({ anomaly }: { anomaly: PackageAnomalyDetail }) {
  const { t } = useTranslation()
  const canOpenRequests = usePermission('stock_adjustment_requests.view')
  const { requests, movements } = anomaly.regularization

  return (
    <RegionCard title={t('packageAnomalies.sections.regularization')} description={t('packageAnomalies.regularization.hint')}>
      {requests.length === 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.regularization.none')}</p> : null}

      {requests.map((request) => (
        <article key={request.id} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
          <p className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{request.articleCode}</span>
            <span>{request.statusLabel}</span>
          </p>
          <p className="text-muted-foreground">
            {t('packageAnomalies.regularization.quantities', { displayed: request.displayedQuantity, requested: request.requestedQuantity })}
            {request.locationCode ? ` · ${request.locationCode}` : ''}
          </p>
          {request.reviewedAt ? (
            <p className="text-xs text-muted-foreground">{[request.reviewerName, formatDateTime(request.reviewedAt)].filter(Boolean).join(' · ')}</p>
          ) : null}
          {request.reviewComment ? <p>{request.reviewComment}</p> : null}
          {canOpenRequests ? (
            <Link to={`/stock/adjustment-requests/${request.id}`} className="text-xs underline">{t('packageAnomalies.regularization.openRequest')}</Link>
          ) : null}
        </article>
      ))}

      {movements.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm">
          {movements.map((movement) => (
            <li key={movement.id}>
              {t(`packageAnomalies.regularization.${movement.direction}`, { quantity: movement.quantity })}
              {` · ${[movement.articleCode, movement.locationCode, formatDateTime(movement.createdAt)].filter(Boolean).join(' · ')}`}
            </li>
          ))}
        </ul>
      ) : null}
    </RegionCard>
  )
}

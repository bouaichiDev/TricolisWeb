import { useTranslation } from 'react-i18next'

import { DetailField } from '@/shared/components/layout/DetailField'
import { formatDateTime } from '@/shared/utils/format'

import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { AnomalyStatusBadge } from './AnomalyStatusBadge'
import { RegionCard } from './RegionCard'

/** L'anomalie elle-même : ce qui s'est passé et ce qui en a été décidé. */
export function AnomalySummary({ anomaly }: { anomaly: PackageAnomalyDetail }) {
  const { t } = useTranslation()
  const packageRef = anomaly.package

  return (
    <RegionCard title={t('packageAnomalies.sections.anomaly')}>
      <dl className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        <DetailField label={t('packageAnomalies.fields.status')}><AnomalyStatusBadge status={anomaly.status} foundAtDepot={anomaly.foundAtDepot} /></DetailField>
        <DetailField label={t('packageAnomalies.fields.type')}>{anomaly.type.label}</DetailField>
        <DetailField label={t('packageAnomalies.fields.source')}>{t(`packageAnomalies.source.${anomaly.source}`)}</DetailField>
        <DetailField label={t('packageAnomalies.fields.package')}>{packageRef?.barcode ?? packageRef?.reference}</DetailField>
        <DetailField label={t('packageAnomalies.fields.order')}>{packageRef?.orderNumber}</DetailField>
        <DetailField label={t('packageAnomalies.fields.customer')}>{packageRef?.customer?.name}</DetailField>
        <DetailField label={t('packageAnomalies.fields.tour')}>{anomaly.tour?.tourNumber}</DetailField>
        <DetailField label={t('packageAnomalies.fields.depot')}>{anomaly.depot?.name}</DetailField>
        <DetailField label={t('packageAnomalies.fields.openedAt')}>{formatDateTime(anomaly.openedAt)}</DetailField>
        <DetailField label={t('packageAnomalies.fields.openedBy')}>{anomaly.openedBy?.name}</DetailField>
        <DetailField label={t('packageAnomalies.fields.reason')}>{anomaly.reason}</DetailField>
        <DetailField label={t('packageAnomalies.fields.resolution')}>{anomaly.resolution}</DetailField>
        <DetailField label={t('packageAnomalies.fields.resolvedAt')}>{anomaly.resolvedAt ? formatDateTime(anomaly.resolvedAt) : null}</DetailField>
        <DetailField label={t('packageAnomalies.fields.resolvedBy')}>{anomaly.resolvedBy?.name}</DetailField>
      </dl>
    </RegionCard>
  )
}

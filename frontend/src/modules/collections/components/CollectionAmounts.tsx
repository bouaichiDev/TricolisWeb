import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { RegionCard } from '@/modules/packageAnomalies/components/RegionCard'
import { DetailField } from '@/shared/components/layout/DetailField'
import { formatDate, formatMoney } from '@/shared/utils/format'

import type { Collection } from '../types/collection'
import { CollectionFlagBadges, CollectionStatusBadge } from './CollectionBadges'

/** Les montants de l'encaissement. Le déclaré est provisoire : seul le validé compte au règlement. */
export function CollectionAmounts({ collection }: { collection: Collection }) {
  const { t } = useTranslation()
  const money = (value: string) => formatMoney(value, collection.currencyCode)
  const { orderService, tour, totals } = collection

  return (
    <RegionCard title={t('collections.sections.amounts')} description={t('collections.provisionalNote')}>
      <dl className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
        <DetailField label={t('collections.fields.expected')}>{money(totals.expected)}</DetailField>
        <DetailField label={t('collections.fields.declared')}>{money(totals.declared)}</DetailField>
        <DetailField label={t('collections.fields.validated')}>{money(totals.validated)}</DetailField>
        <DetailField label={t('collections.fields.rejected')}>{money(totals.rejected)}</DetailField>
        <DetailField label={t('collections.fields.remaining')}>{money(totals.remaining)}</DetailField>
        <DetailField label={t('collections.fields.currency')}>{collection.currencyCode}</DetailField>
        <DetailField label={t('collections.fields.beneficiary')}>{collection.beneficiary}</DetailField>
        <DetailField label={t('collections.fields.reference')}>{collection.reference}</DetailField>
        <DetailField label={t('collections.fields.status')}>
          <span className="flex flex-wrap gap-1">
            <CollectionStatusBadge settled={totals.settled} />
            <CollectionFlagBadges flags={collection.flags} />
          </span>
        </DetailField>
        <DetailField label={t('collections.fields.order')}>
          {orderService?.orderId ? (
            <Link to={`/orders/${orderService.orderId}`} className="text-primary hover:underline">{orderService.orderNumber ?? orderService.orderId}</Link>
          ) : null}
        </DetailField>
        <DetailField label={t('collections.fields.service')}>{orderService?.number}</DetailField>
        <DetailField label={t('collections.fields.customer')}>{orderService?.customerName}</DetailField>
        <DetailField label={t('collections.fields.tour')}>{tour ? [tour.number, formatDate(tour.date)].filter(Boolean).join(' · ') : null}</DetailField>
        <DetailField label={t('collections.fields.driver')}>{tour?.driverName}</DetailField>
        <DetailField label={t('collections.fields.provider')}>{tour?.providerName}</DetailField>
      </dl>
    </RegionCard>
  )
}

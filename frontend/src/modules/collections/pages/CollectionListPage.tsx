import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { RowActions } from '@/shared/components/data/RowActions'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { formatMoney } from '@/shared/utils/format'

import { CollectionFlagBadges, CollectionStatusBadge } from '../components/CollectionBadges'
import { CollectionFilterBar } from '../components/CollectionFilterBar'
import { CollectionTotalsBar } from '../components/CollectionTotalsBar'
import { useCollectionFilters } from '../hooks/useCollectionFilters'
import { useCollectionList, useCollectionSettings, useCollectionSummary } from '../hooks/useCollections'
import type { Collection } from '../types/collection'

const dash = <span className="text-muted-foreground">—</span>
const money = (value: string, currency: string) => <span className="tabular-nums">{formatMoney(value, currency)}</span>

/**
 * Les encaissements de l'organisation : ce qui est attendu, déclaré par le chauffeur, validé au
 * bureau. Le déclaré reste provisoire ; seul le validé règle.
 */
export function CollectionListPage() {
  const { t } = useTranslation()
  const { filters, patch } = useCollectionFilters()
  const settings = useCollectionSettings()
  const summary = useCollectionSummary(filters)
  const { data, isPending, error, refetch } = useCollectionList(filters)
  const detail = (row: Collection) => `/billing/collections/${row.id}`

  const columns: Column<Collection>[] = [
    {
      key: 'order',
      header: t('collections.fields.orderService'),
      cell: (row) => (
        <Link to={detail(row)} className="flex flex-col font-medium text-primary hover:underline">
          <span>{row.orderService?.orderNumber ?? '—'}</span>
          <span className="text-xs text-muted-foreground">{row.orderService?.number ?? ''}</span>
        </Link>
      ),
    },
    { key: 'customer', header: t('collections.fields.customer'), cell: (row) => row.orderService?.customerName ?? dash },
    {
      key: 'tour',
      header: t('collections.fields.tour'),
      hideOnMobile: true,
      cell: (row) => row.tour ? (
        <span className="flex flex-col">
          <span>{row.tour.number ?? '—'}</span>
          <span className="text-xs text-muted-foreground">{[row.tour.driverName, row.tour.providerName].filter(Boolean).join(' · ')}</span>
        </span>
      ) : dash,
    },
    { key: 'expected', header: t('collections.fields.expected'), className: 'text-right', cell: (row) => money(row.totals.expected, row.currencyCode) },
    { key: 'declared', header: t('collections.fields.declared'), className: 'text-right', hideOnMobile: true, cell: (row) => money(row.totals.declared, row.currencyCode) },
    { key: 'validated', header: t('collections.fields.validated'), className: 'text-right', cell: (row) => money(row.totals.validated, row.currencyCode) },
    { key: 'remaining', header: t('collections.fields.remaining'), className: 'text-right', cell: (row) => money(row.totals.remaining, row.currencyCode) },
    {
      key: 'status',
      header: t('collections.fields.status'),
      cell: (row) => (
        <span className="flex flex-col gap-1">
          <CollectionStatusBadge settled={row.totals.settled} />
          <CollectionFlagBadges flags={row.flags} />
        </span>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('collections.title')} description={t('collections.subtitle')} />

      <CollectionFilterBar filters={filters} settings={settings.data} onChange={patch} />
      <CollectionTotalsBar summary={summary.data} />

      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(row) => row.id}
        meta={data?.meta}
        isLoading={isPending}
        error={error}
        onPageChange={(page) => patch({ page })}
        onPerPageChange={(perPage) => patch({ perPage })}
        onRetry={() => void refetch()}
        actions={(row) => <RowActions actions={[{ key: 'view', icon: Eye, label: t('common.view'), to: detail(row) }]} />}
        emptyMessage={t('collections.empty')}
      />
    </div>
  )
}

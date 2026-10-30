import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { SearchInput } from '@/shared/components/data/SearchInput'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { formatDateTime } from '@/shared/utils/format'

import { useReceptionList } from '../hooks/useReceptions'
import type { Reception, ReceptionFilters } from '../types/reception'

/**
 * Réceptions des dépôts de l'utilisateur.
 *
 * **Aucune création ici** : une réception naît de l'import des commandes, avec
 * ses colis ; le dépôt la constate. La recherche accepte `45879` ou
 * `IKEA-45879`.
 */
export function ReceptionListPage() {
  const { t } = useTranslation()
  const [filters, setFilters] = useState<ReceptionFilters>({ page: 1, perPage: 25 })
  const { data, isPending, error, refetch } = useReceptionList(filters)

  const columns: Column<Reception>[] = [
    {
      key: 'number',
      header: t('receptions.fields.number'),
      cell: (row) => (
        <Link to={`/receptions/${row.id}`} className="font-medium underline-offset-2 hover:underline">
          {row.displayNumber}
        </Link>
      ),
    },
    { key: 'customer', header: t('receptions.fields.customer'), cell: (row) => row.customer?.name ?? '—' },
    { key: 'depot', header: t('receptions.fields.depot'), cell: (row) => row.depot?.name ?? '—' },
    { key: 'progress', header: t('receptions.fields.progress'), cell: (row) => (row.counts ? `${row.counts.total - row.counts.expected} / ${row.counts.total}` : '—') },
    { key: 'status', header: t('receptions.fields.status'), cell: (row) => <StatusBadge status={row.status} source="reception" /> },
    { key: 'updated', header: t('receptions.fields.closedAt'), cell: (row) => formatDateTime(row.closedAt) },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('receptions.title')} description={t('receptions.description')} />

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          label={t('receptions.search')}
          value={filters.search ?? ''}
          onChange={(search) => setFilters((current) => ({ ...current, page: 1, search: search || undefined }))}
        />
      </div>

      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(row) => row.id}
        meta={data?.meta}
        isLoading={isPending}
        error={error}
        onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
        onPerPageChange={(perPage) => setFilters((current) => ({ ...current, perPage, page: 1 }))}
        onRetry={() => void refetch()}
        emptyMessage={t('receptions.empty')}
      />
    </div>
  )
}

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { SearchInput } from '@/shared/components/data/SearchInput'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'
import { formatDateTime } from '@/shared/utils/format'

import { ExceptionalReceptionDialog } from '../components/ExceptionalReceptionDialog'
import { useCreateExceptionalReception } from '../hooks/useExceptionalCreations'
import { useReceptionList } from '../hooks/useReceptions'
import type { Reception, ReceptionFilters } from '../types/reception'

/**
 * Réceptions des dépôts de l'utilisateur.
 *
 * Une réception naît de l'import des commandes, avec ses colis ; le dépôt la
 * constate. Seule exception : la réception exceptionnelle d'un transport non
 * annoncé, gardée par `receptions.create_exceptional` et motivée. La recherche
 * accepte `45879` ou `IKEA-45879`.
 */
export function ReceptionListPage() {
  const { t } = useTranslation()
  const [filters, setFilters] = useState<ReceptionFilters>({ page: 1, perPage: 25 })
  const { data, isPending, error, refetch } = useReceptionList(filters)
  const canCreateExceptional = usePermission('receptions.create_exceptional')
  const createExceptional = useCreateExceptionalReception()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)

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
      <PageHeader
        title={t('receptions.title')}
        description={t('receptions.description')}
        actions={canCreateExceptional ? (
          <Button variant="outline" onClick={() => setCreating(true)}>{t('receptions.exceptional.receptionAction')}</Button>
        ) : null}
      />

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

      <ExceptionalReceptionDialog
        key={creating ? 'open' : 'closed'}
        open={creating}
        isPending={createExceptional.isPending}
        onOpenChange={setCreating}
        onSubmit={(payload) => createExceptional.mutate(payload, { onSuccess: (reception) => navigate(`/receptions/${reception.id}`) })}
      />
    </div>
  )
}

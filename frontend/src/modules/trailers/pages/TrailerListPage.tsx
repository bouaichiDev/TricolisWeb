import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { useProviderOptions } from '@/modules/providers/hooks/useProviders'
import { StatusFilterSelect } from '@/modules/statuses/components/StatusFilterSelect'
import { useTypeItemOptions } from '@/modules/types/hooks/useTypes'
import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { SearchInput } from '@/shared/components/data/SearchInput'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Button } from '@/shared/components/ui/button'

import { useTrailerList } from '../hooks/useTrailers'
import { COUPLING_TYPES, type Trailer, type TrailerFilters } from '../types/trailer'

/** Liste des remorques : mêmes filtres que les véhicules, plus l'attelage. */
export function TrailerListPage() {
  const { t } = useTranslation()
  const providers = useProviderOptions()
  const types = useTypeItemOptions('trailer')

  const [filters, setFilters] = useState<TrailerFilters>({
    page: 1,
    perPage: 25,
    sort: 'code',
    direction: 'asc',
  })

  const { data, isPending, error, refetch } = useTrailerList(filters)

  const patch = (next: Partial<TrailerFilters>) =>
    setFilters((current) => ({ ...current, page: 1, ...next }))

  const dash = <span className="text-muted-foreground">—</span>

  const columns: Column<Trailer>[] = [
    {
      key: 'code',
      header: t('trailers.fields.code'),
      sortKey: 'code',
      cell: (row) => (
        <Link to={`/trailers/${row.id}`} className="font-medium text-primary hover:underline">
          {row.code}
        </Link>
      ),
    },
    {
      key: 'registrationNumber',
      header: t('trailers.fields.registrationNumber'),
      sortKey: 'registration_number',
      cell: (row) => row.registrationNumber,
    },
    {
      key: 'couplingType',
      header: t('fleet.fields.couplingType'),
      cell: (row) => t(`fleet.coupling.${row.couplingType}`),
    },
    {
      key: 'trailerType',
      header: t('trailers.fields.trailerType'),
      hideOnMobile: true,
      cell: (row) => row.trailerTypeName ?? dash,
    },
    {
      key: 'provider',
      header: t('trailers.fields.provider'),
      hideOnMobile: true,
      cell: (row) => row.providerName ?? dash,
    },
    {
      key: 'capacities',
      header: t('trailers.capacities'),
      hideOnMobile: true,
      cell: (row) => (
        <span className="text-sm text-muted-foreground">
          {t('vehicles.capacitySummary', {
            payload: row.payloadCapacity,
            volume: row.volumeCapacity,
            pallets: row.palletCapacity,
          })}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('trailers.fields.status'),
      sortKey: 'status',
      cell: (row) => <StatusBadge status={row.status} source="trailer" />,
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('trailers.title')}
        description={t('trailers.subtitle')}
        actions={
          <PermissionGuard permission="trailers.create">
            <Button asChild>
              <Link to="/trailers/create">
                <Plus className="size-4" aria-hidden />
                {t('trailers.create')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SearchInput
          value={filters.search ?? ''}
          onChange={(search) => patch({ search: search || undefined })}
        />
        <AsyncSelect
          label={t('trailers.fields.provider')}
          value={filters.providerId ?? 'all'}
          onChange={(value) => patch({ providerId: value === 'all' ? undefined : value })}
          options={[{ value: 'all', label: t('common.all') }, ...providers.options]}
          isLoading={providers.isLoading}
        />
        <AsyncSelect
          label={t('trailers.fields.trailerType')}
          value={filters.trailerTypeId ?? 'all'}
          onChange={(value) => patch({ trailerTypeId: value === 'all' ? undefined : value })}
          options={[{ value: 'all', label: t('common.all') }, ...types.options]}
          isLoading={types.isLoading}
        />
        <AsyncSelect
          label={t('fleet.fields.couplingType')}
          value={filters.couplingType ?? 'all'}
          onChange={(value) => patch({ couplingType: value === 'all' ? undefined : value })}
          options={[
            { value: 'all', label: t('common.all') },
            ...COUPLING_TYPES.map((type) => ({ value: type, label: t(`fleet.coupling.${type}`) })),
          ]}
        />
        <StatusFilterSelect
          source="trailer"
          value={filters.status}
          onChange={(status) => patch({ status })}
        />
      </div>

      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(row) => row.id}
        meta={data?.meta}
        isLoading={isPending}
        error={error}
        sort={filters.sort}
        direction={filters.direction}
        onSortChange={(sortKey) =>
          setFilters((current) => ({
            ...current,
            sort: sortKey,
            direction: current.sort === sortKey && current.direction === 'asc' ? 'desc' : 'asc',
          }))
        }
        onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
        onPerPageChange={(perPage) => setFilters((current) => ({ ...current, perPage, page: 1 }))}
        onRetry={() => void refetch()}
        emptyMessage={t('trailers.empty')}
      />
    </div>
  )
}

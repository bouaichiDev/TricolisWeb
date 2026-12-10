import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { RowActions } from '@/shared/components/data/RowActions'
import { SearchInput } from '@/shared/components/data/SearchInput'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'

import { useDeleteMeasurementUnit, useMeasurementUnitList } from '../hooks/useMeasurementUnits'
import type { MeasurementUnit, MeasurementUnitFilters } from '../types/measurementUnit'

/** Liste des unités de mesure ; celles du système se consultent, sans se supprimer. */
export function MeasurementUnitListPage() {
  const { t } = useTranslation()

  const [filters, setFilters] = useState<MeasurementUnitFilters>({
    page: 1,
    perPage: 25,
    sort: 'code',
    direction: 'asc',
  })
  const [deleting, setDeleting] = useState<MeasurementUnit | null>(null)

  const { data, isPending, error, refetch } = useMeasurementUnitList(filters)
  const remove = useDeleteMeasurementUnit()

  const columns: Column<MeasurementUnit>[] = [
    {
      key: 'code',
      header: t('measurementUnits.fields.code'),
      sortKey: 'code',
      cell: (row) => (
        <Link to={`/measurement-units/${row.id}/edit`} className="font-medium text-primary hover:underline">
          {row.code}
        </Link>
      ),
    },
    { key: 'name', header: t('measurementUnits.fields.name'), sortKey: 'name', cell: (row) => row.name },
    { key: 'symbol', header: t('measurementUnits.fields.symbol'), cell: (row) => row.symbol },
    {
      key: 'dimension',
      header: t('measurementUnits.fields.dimension'),
      hideOnMobile: true,
      cell: (row) => t(`measurementUnits.dimensions.${row.dimension}`),
    },
    {
      key: 'system',
      header: t('measurementUnits.fields.origin'),
      hideOnMobile: true,
      cell: (row) =>
        row.isSystem ? <Badge variant="secondary">{t('measurementUnits.system')}</Badge> : t('measurementUnits.custom'),
    },
    { key: 'status', header: t('measurementUnits.fields.status'), cell: (row) => <StatusBadge status={row.status} /> },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('measurementUnits.title')}
        description={t('measurementUnits.subtitle')}
        actions={
          <PermissionGuard permission="measurement_units.manage">
            <Button asChild>
              <Link to="/measurement-units/create">
                <Plus className="size-4" aria-hidden />
                {t('measurementUnits.create')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <SearchInput
        value={filters.search ?? ''}
        onChange={(search) => setFilters((current) => ({ ...current, page: 1, search: search || undefined }))}
      />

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
        actions={(row) => (
          <RowActions
            actions={
              row.isSystem
                ? []
                : [
                    {
                      key: 'delete',
                      icon: Trash2,
                      label: t('common.delete'),
                      tone: 'danger',
                      permission: 'measurement_units.manage',
                      onClick: () => setDeleting(row),
                    },
                  ]
            }
          />
        )}
        onRetry={() => void refetch()}
        emptyMessage={t('measurementUnits.empty')}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('confirm.deleteTitle')}
        description={t('confirm.deleteEntity', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        isPending={remove.isPending}
        onConfirm={() => {
          if (deleting === null) return
          // Une unité encore utilisée est refusée en 409 : le message est montré tel quel.
          remove.mutate(deleting.id, {
            onSuccess: () => setDeleting(null),
            onError: (failure) => {
              setDeleting(null)
              toast.error(failure.message)
            },
          })
        }}
      />
    </div>
  )
}

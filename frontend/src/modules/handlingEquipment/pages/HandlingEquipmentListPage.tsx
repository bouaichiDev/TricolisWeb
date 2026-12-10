import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { StatusFilterSelect } from '@/modules/statuses/components/StatusFilterSelect'
import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { RowActions } from '@/shared/components/data/RowActions'
import { SearchInput } from '@/shared/components/data/SearchInput'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Button } from '@/shared/components/ui/button'

import { useDeleteHandlingEquipment, useHandlingEquipmentList } from '../hooks/useHandlingEquipment'
import type { HandlingEquipment, HandlingEquipmentFilters } from '../types/handlingEquipment'

/** Liste des engins de manutention. */
export function HandlingEquipmentListPage() {
  const { t } = useTranslation()

  const [filters, setFilters] = useState<HandlingEquipmentFilters>({ page: 1, perPage: 25 })
  const [deleting, setDeleting] = useState<HandlingEquipment | null>(null)

  const { data, isPending, error, refetch } = useHandlingEquipmentList(filters)
  const remove = useDeleteHandlingEquipment()

  const patch = (next: Partial<HandlingEquipmentFilters>) =>
    setFilters((current) => ({ ...current, page: 1, ...next }))

  const dash = <span className="text-muted-foreground">—</span>

  const columns: Column<HandlingEquipment>[] = [
    {
      key: 'code',
      header: t('handlingEquipment.fields.code'),
      cell: (row) => (
        <Link to={`/handling-equipment/${row.id}`} className="font-medium text-primary hover:underline">
          {row.code}
        </Link>
      ),
    },
    { key: 'name', header: t('handlingEquipment.fields.name'), cell: (row) => row.name },
    {
      key: 'type',
      header: t('handlingEquipment.fields.handlingType'),
      hideOnMobile: true,
      cell: (row) => row.handlingType?.name ?? dash,
    },
    {
      key: 'weight',
      header: t('handlingEquipment.fields.weightKg'),
      hideOnMobile: true,
      cell: (row) => `${row.weightKg} kg`,
    },
    {
      key: 'status',
      header: t('handlingEquipment.fields.status'),
      cell: (row) => <StatusBadge status={row.status} source="handling_equipment" />,
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('handlingEquipment.title')}
        description={t('handlingEquipment.subtitle')}
        actions={
          <PermissionGuard permission="handling_equipment.create">
            <Button asChild>
              <Link to="/handling-equipment/create">
                <Plus className="size-4" aria-hidden />
                {t('handlingEquipment.create')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <SearchInput value={filters.search ?? ''} onChange={(search) => patch({ search: search || undefined })} />
        <StatusFilterSelect source="handling_equipment" value={filters.status} onChange={(status) => patch({ status })} />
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
        actions={(row) => (
          <RowActions
            actions={[
              {
                key: 'delete',
                icon: Trash2,
                label: t('common.delete'),
                tone: 'danger',
                permission: 'handling_equipment.delete',
                onClick: () => setDeleting(row),
              },
            ]}
          />
        )}
        onRetry={() => void refetch()}
        emptyMessage={t('handlingEquipment.empty')}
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
          // Un engin embarqué sur une tournée est refusé en 409 : le message est montré tel quel.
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

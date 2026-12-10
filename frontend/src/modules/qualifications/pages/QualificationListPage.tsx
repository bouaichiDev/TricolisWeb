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
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'

import { useDeleteQualification, useQualificationList } from '../hooks/useQualifications'
import {
  QUALIFICATION_KINDS,
  QUALIFICATION_TARGETS,
  type Qualification,
  type QualificationFilters,
} from '../types/qualification'

/** Liste des aptitudes ; celles du système se renomment ou se désactivent, sans se supprimer. */
export function QualificationListPage() {
  const { t } = useTranslation()

  const [filters, setFilters] = useState<QualificationFilters>({
    page: 1,
    perPage: 25,
    sort: 'name',
    direction: 'asc',
  })
  const [deleting, setDeleting] = useState<Qualification | null>(null)

  const { data, isPending, error, refetch } = useQualificationList(filters)
  const remove = useDeleteQualification()

  const patch = (next: Partial<QualificationFilters>) =>
    setFilters((current) => ({ ...current, page: 1, ...next }))

  const dash = <span className="text-muted-foreground">—</span>

  const columns: Column<Qualification>[] = [
    {
      key: 'code',
      header: t('qualifications.fields.code'),
      sortKey: 'code',
      cell: (row) => (
        <Link to={`/qualifications/${row.id}/edit`} className="font-medium text-primary hover:underline">
          {row.code}
        </Link>
      ),
    },
    { key: 'name', header: t('qualifications.fields.name'), sortKey: 'name', cell: (row) => row.name },
    { key: 'kind', header: t('qualifications.fields.kind'), sortKey: 'kind', cell: (row) => t(`qualifications.kinds.${row.kind}`) },
    {
      key: 'target',
      header: t('qualifications.fields.target'),
      sortKey: 'target',
      hideOnMobile: true,
      cell: (row) => t(`qualifications.targets.${row.target}`),
    },
    { key: 'maxLevel', header: t('qualifications.fields.maxLevel'), hideOnMobile: true, cell: (row) => row.maxLevel ?? dash },
    { key: 'unit', header: t('qualifications.fields.valueUnit'), hideOnMobile: true, cell: (row) => row.valueUnit?.symbol ?? dash },
    {
      key: 'system',
      header: t('qualifications.fields.status'),
      cell: (row) => (
        <span className="flex items-center gap-2">
          <StatusBadge status={row.status} />
          {row.isSystem ? <Badge variant="secondary">{t('qualifications.system')}</Badge> : null}
        </span>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('qualifications.title')}
        description={t('qualifications.subtitle')}
        actions={
          <PermissionGuard permission="qualifications.manage">
            <Button asChild>
              <Link to="/qualifications/create">
                <Plus className="size-4" aria-hidden />
                {t('qualifications.create')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <SearchInput value={filters.search ?? ''} onChange={(search) => patch({ search: search || undefined })} />
        <AsyncSelect
          label={t('qualifications.fields.kind')}
          value={filters.kind ?? 'all'}
          onChange={(value) => patch({ kind: value === 'all' ? undefined : value })}
          options={[
            { value: 'all', label: t('common.all') },
            ...QUALIFICATION_KINDS.map((value) => ({ value, label: t(`qualifications.kinds.${value}`) })),
          ]}
        />
        <AsyncSelect
          label={t('qualifications.fields.target')}
          value={filters.target ?? 'all'}
          onChange={(value) => patch({ target: value === 'all' ? undefined : value })}
          options={[
            { value: 'all', label: t('common.all') },
            ...QUALIFICATION_TARGETS.map((value) => ({ value, label: t(`qualifications.targets.${value}`) })),
          ]}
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
                      permission: 'qualifications.manage',
                      onClick: () => setDeleting(row),
                    },
                  ]
            }
          />
        )}
        onRetry={() => void refetch()}
        emptyMessage={t('qualifications.empty')}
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
          // Une aptitude attribuée ou exigée est refusée en 409 : le message est montré tel quel.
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

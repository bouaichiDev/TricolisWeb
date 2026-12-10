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
import { usePermission } from '@/shared/hooks/usePermission'

import { useDeleteTeam, useTeamList } from '../hooks/useTeams'
import type { Team, TeamFilters } from '../types/team'

/** Liste des équipes ; le code mène à la modification pour qui peut la faire. */
export function TeamListPage() {
  const { t } = useTranslation()
  const canEdit = usePermission('teams.update')

  const [filters, setFilters] = useState<TeamFilters>({
    page: 1,
    perPage: 25,
    sort: 'code',
    direction: 'asc',
  })

  const [deleting, setDeleting] = useState<Team | null>(null)
  const { data, isPending, error, refetch } = useTeamList(filters)
  const remove = useDeleteTeam()

  const patch = (next: Partial<TeamFilters>) =>
    setFilters((current) => ({ ...current, page: 1, ...next }))

  const columns: Column<Team>[] = [
    {
      key: 'code',
      header: t('teams.fields.code'),
      sortKey: 'code',
      cell: (row) =>
        canEdit ? (
          <Link to={`/teams/${row.id}/edit`} className="font-medium text-primary hover:underline">
            {row.code}
          </Link>
        ) : (
          <span className="font-medium">{row.code}</span>
        ),
    },
    { key: 'name', header: t('teams.fields.name'), sortKey: 'name', cell: (row) => row.name },
    {
      key: 'lead',
      header: t('teams.fields.lead'),
      hideOnMobile: true,
      cell: (row) =>
        row.members?.find((member) => member.role === 'lead')?.name ?? (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'status',
      header: t('teams.fields.status'),
      sortKey: 'status',
      cell: (row) => <StatusBadge status={row.status} source="team" />,
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('teams.title')}
        description={t('teams.subtitle')}
        actions={
          <PermissionGuard permission="teams.create">
            <Button asChild>
              <Link to="/teams/create">
                <Plus className="size-4" aria-hidden />
                {t('teams.create')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <SearchInput
          value={filters.search ?? ''}
          onChange={(search) => patch({ search: search || undefined })}
        />
        <StatusFilterSelect
          source="team"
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
        actions={(row) => (
          <RowActions
            actions={[
              {
                key: 'delete',
                icon: Trash2,
                label: t('common.delete'),
                tone: 'danger',
                permission: 'teams.delete',
                onClick: () => setDeleting(row),
              },
            ]}
          />
        )}
        onRetry={() => void refetch()}
        emptyMessage={t('teams.empty')}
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
          // Un refus du serveur (équipe encore utilisée, par exemple) est montré tel quel.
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

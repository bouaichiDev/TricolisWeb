import { Ban } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'

import { useMobileDevices, useRevokeMobileDevice } from '../hooks/useMobileDevices'
import type { MobileDevice } from '../types/mobileDevice'

/**
 * Les appareils de l'application mobile, de l'organisation ou d'un compte (`userId`), et leur révocation.
 *
 * Le dialogue dit ce que le geste ne fait pas : rien n'est effacé à distance. Un téléphone volé garde ce qu'il a déjà
 * téléchargé, et un responsable doit le savoir au moment de décider.
 */
export function MobileDevicesTable({ userId, search, showUser = true }: { userId?: string; search?: string; showUser?: boolean }) {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [target, setTarget] = useState<MobileDevice | null>(null)

  const { data, isPending, error, refetch } = useMobileDevices({ page, perPage, userId, search: search || undefined })
  const revoke = useRevokeMobileDevice()

  const columns: Column<MobileDevice>[] = [
    { key: 'name', header: t('users.devices.name'), cell: (row) => <span className="font-medium">{row.name}</span> },
    ...(showUser
      ? [{ key: 'user', header: t('users.devices.user'), cell: (row: MobileDevice) => row.user.fullName ?? row.user.email ?? '—' }]
      : []),
    { key: 'platform', header: t('users.devices.platform'), hideOnMobile: true, cell: (row) => [row.platform, row.appVersion].filter(Boolean).join(' · ') },
    { key: 'lastSeenAt', header: t('users.devices.lastSeenAt'), cell: (row) => formatDateTime(row.lastSeenAt) },
    {
      key: 'state',
      header: t('users.devices.state'),
      cell: (row) =>
        row.revokedAt === null ? (
          <Badge variant="secondary" className="font-normal">{t('users.devices.active')}</Badge>
        ) : (
          <Badge variant="destructive" className="font-normal">{t('users.devices.revokedOn', { date: formatDateTime(row.revokedAt) })}</Badge>
        ),
    },
  ]

  return (
    <>
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(row) => row.id}
        meta={data?.meta}
        isLoading={isPending}
        error={error}
        emptyMessage={t('users.devices.empty')}
        onPageChange={setPage}
        onPerPageChange={(size) => {
          setPerPage(size)
          setPage(1)
        }}
        onRetry={() => void refetch()}
        actions={(row) =>
          row.revokedAt === null ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setTarget(row)}>
              <Ban className="size-4" aria-hidden />
              {t('users.devices.revoke')}
            </Button>
          ) : null
        }
      />

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null)
        }}
        title={t('users.devices.revoke')}
        description={t('users.devices.revokeConfirm', { name: target?.name ?? '' })}
        confirmLabel={t('users.devices.revoke')}
        variant="destructive"
        isPending={revoke.isPending}
        onConfirm={() => {
          if (target !== null) revoke.mutate(target.id, { onSuccess: () => setTarget(null) })
        }}
      />
    </>
  )
}

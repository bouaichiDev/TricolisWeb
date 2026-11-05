import { Eye, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { RowActions } from '@/shared/components/data/RowActions'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'

import { AnomalyFilterBar } from '../components/AnomalyFilterBar'
import { AnomalyStatusBadge } from '../components/AnomalyStatusBadge'
import { OpenAnomalyDialog } from '../components/OpenAnomalyDialog'
import { usePackageAnomalyList, usePackageAnomalySettings } from '../hooks/usePackageAnomalies'
import { usePackageAnomalyFilters } from '../hooks/usePackageAnomalyFilters'
import type { PackageAnomalyRow } from '../types/packageAnomaly'

const dash = <span className="text-muted-foreground">—</span>

/**
 * Les colis introuvables ou en anomalie de l'organisation : chercher, filtrer, signaler. L'écran
 * le rappelle : une anomalie ne change rien au stock comptable.
 */
export function PackageAnomalyListPage() {
  const { t } = useTranslation()
  const { filters, patch } = usePackageAnomalyFilters()
  const settings = usePackageAnomalySettings()
  const { data, isPending, error, refetch } = usePackageAnomalyList(filters)
  const [opening, setOpening] = useState(false)

  const columns: Column<PackageAnomalyRow>[] = [
    {
      key: 'package',
      header: t('packageAnomalies.fields.package'),
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.package?.barcode ?? row.package?.reference ?? '—'}</span>
          {row.package?.customer ? <span className="text-xs text-muted-foreground">{row.package.customer.name}</span> : null}
        </span>
      ),
    },
    { key: 'order', header: t('packageAnomalies.fields.order'), hideOnMobile: true, cell: (row) => row.package?.orderNumber ?? dash },
    { key: 'type', header: t('packageAnomalies.fields.type'), cell: (row) => row.type.label },
    { key: 'status', header: t('packageAnomalies.fields.status'), cell: (row) => <AnomalyStatusBadge status={row.status} foundAtDepot={row.foundAtDepot} /> },
    { key: 'tour', header: t('packageAnomalies.fields.tour'), hideOnMobile: true, cell: (row) => row.tour?.tourNumber ?? dash },
    { key: 'depot', header: t('packageAnomalies.fields.depot'), hideOnMobile: true, cell: (row) => row.depot?.name ?? dash },
    { key: 'openedAt', header: t('packageAnomalies.fields.openedAt'), cell: (row) => formatDateTime(row.openedAt) },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('packageAnomalies.title')}
        description={t('packageAnomalies.subtitle')}
        actions={
          <PermissionGuard permission="packages.manage_anomalies">
            <Button onClick={() => setOpening(true)}>
              <Plus className="size-4" aria-hidden />
              {t('packageAnomalies.open')}
            </Button>
          </PermissionGuard>
        }
      />

      <Alert>
        <AlertDescription>{t('packageAnomalies.stockNote')}</AlertDescription>
      </Alert>

      <AnomalyFilterBar filters={filters} settings={settings.data} onChange={patch} />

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
        actions={(row) => <RowActions actions={[{ key: 'view', icon: Eye, label: t('common.view'), to: `/package-anomalies/${row.id}` }]} />}
        emptyMessage={t('packageAnomalies.empty')}
      />

      {opening ? <OpenAnomalyDialog settings={settings.data} onClose={() => setOpening(false)} /> : null}
    </div>
  )
}

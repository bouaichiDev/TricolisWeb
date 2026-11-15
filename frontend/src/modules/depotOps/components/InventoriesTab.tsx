import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'

import { depotFlowsApi, type InventorySession } from '../api/depotFlows.api'
import { InventoryReportDialog } from './InventoryReportDialog'

/** Les inventaires de colis des dépôts servis ; un inventaire soumis s'ouvre pour en lire les écarts et décider. */
export function InventoriesTab() {
  const { t } = useTranslation()
  const query = useQuery({ queryKey: ['package-inventories'], queryFn: () => depotFlowsApi.inventories() })
  const [opened, setOpened] = useState<string | null>(null)
  const scope = (row: InventorySession) => (row.scope === 'zone' ? `${t('depotOps.inventories.scope.zone')} ${row.zoneCode ?? ''}` : row.scope === 'location' ? `${t('depotOps.inventories.scope.location')} ${row.locationCode ?? ''}` : t('depotOps.inventories.scope.depot'))

  const columns: Column<InventorySession>[] = [
    { key: 'reference', header: t('depotOps.inventories.fields.reference'), cell: (row) => <span className="font-mono">{row.reference}</span> },
    { key: 'depot', header: t('depotOps.inventories.fields.depot'), cell: (row) => row.depot ?? '—' },
    { key: 'scope', header: t('depotOps.inventories.fields.scope'), cell: scope },
    { key: 'status', header: t('depotOps.inventories.fields.status'), cell: (row) => t(`depotOps.inventories.status.${row.status}`) },
    { key: 'scans', header: t('depotOps.inventories.fields.scans'), cell: (row) => row.scanCount },
    { key: 'startedAt', header: t('depotOps.inventories.fields.startedAt'), cell: (row) => formatDateTime(row.startedAt) },
    { key: 'action', header: '', cell: (row) => <Button size="sm" variant={row.status === 'submitted' ? 'default' : 'outline'} onClick={() => setOpened(row.id)}>{t(row.status === 'submitted' ? 'depotOps.inventories.review' : 'depotOps.inventories.open')}</Button> },
  ]

  return (
    <>
      <DataTable columns={columns} rows={query.data ?? []} rowKey={(row) => row.id} isLoading={query.isPending} error={query.error} onRetry={() => void query.refetch()} emptyMessage={t('depotOps.inventories.empty')} />
      <InventoryReportDialog key={opened ?? 'none'} id={opened} onClose={() => setOpened(null)} />
    </>
  )
}

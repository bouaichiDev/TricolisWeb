import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { formatDateTime } from '@/shared/utils/format'

import { depotFlowsApi, type Transfer } from '../api/depotFlows.api'

/**
 * Les transferts entre les dépôts servis : départ, arrivée, état et constat de chaque colis à l'arrivée (lu dans la
 * réception générée). Préparer et expédier se font au dépôt, sur le mobile.
 */
export function TransfersTab() {
  const { t } = useTranslation()
  const query = useQuery({ queryKey: ['depot-transfers'], queryFn: () => depotFlowsApi.transfers() })
  const arrival = (row: Transfer) => {
    const counts = row.lines.reduce<Record<string, number>>((all, line) => {
      const key = line.arrival?.presence ?? 'none'
      return { ...all, [key]: (all[key] ?? 0) + 1 }
    }, {})
    return Object.entries(counts).filter(([key]) => key !== 'none').map(([key, count]) => `${t(`depotOps.transfers.arrival.${key}`)} ${count}`).join(' · ') || '—'
  }

  const columns: Column<Transfer>[] = [
    { key: 'reference', header: t('depotOps.transfers.fields.reference'), cell: (row) => <span className="font-mono">{row.reference}</span> },
    { key: 'route', header: t('depotOps.transfers.fields.route'), cell: (row) => `${row.fromDepotName ?? '—'} → ${row.toDepotName ?? '—'}` },
    { key: 'status', header: t('depotOps.transfers.fields.status'), cell: (row) => (row.status === 'shipped' ? t(row.received ? 'depotOps.transfers.received' : 'depotOps.transfers.inTransit') : t(`depotOps.transfers.status.${row.status}`)) },
    { key: 'packages', header: t('depotOps.transfers.fields.packages'), cell: (row) => row.lines.length },
    { key: 'arrival', header: t('depotOps.transfers.fields.arrival'), cell: arrival },
    { key: 'transport', header: t('depotOps.transfers.fields.transport'), cell: (row) => row.transport ?? '—' },
    { key: 'shippedAt', header: t('depotOps.transfers.fields.shippedAt'), cell: (row) => formatDateTime(row.shippedAt) },
  ]

  return <DataTable columns={columns} rows={query.data ?? []} rowKey={(row) => row.id} isLoading={query.isPending} error={query.error} onRetry={() => void query.refetch()} emptyMessage={t('depotOps.transfers.empty')} />
}

import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { formatDateTime } from '@/shared/utils/format'

import { depotFlowsApi, type PickupDone, type PickupDue } from '../api/depotFlows.api'

/** Les retraits client : attendus aux dépôts (colis présents ou non), puis remis (bénéficiaire, complet ou partiel). */
export function PickupsTab() {
  const { t } = useTranslation()
  const query = useQuery({ queryKey: ['depot-pickups'], queryFn: depotFlowsApi.pickups })

  const due: Column<PickupDue>[] = [
    { key: 'order', header: t('depotOps.pickups.fields.order'), cell: (row) => row.orderNumber ?? '—' },
    { key: 'customer', header: t('depotOps.pickups.fields.customer'), cell: (row) => row.customerName ?? '—' },
    { key: 'contact', header: t('depotOps.pickups.fields.contact'), cell: (row) => row.contactName ?? '—' },
    { key: 'packages', header: t('depotOps.pickups.fields.packages'), cell: (row) => t('depotOps.pickups.remaining', { left: row.packages.filter((pkg) => !pkg.handedOver).length, total: row.packages.length }) },
    { key: 'absent', header: t('depotOps.pickups.fields.absent'), cell: (row) => row.packages.filter((pkg) => !pkg.atDepot && !pkg.handedOver).map((pkg) => pkg.barcode).join(', ') || '—' },
  ]
  const done: Column<PickupDone>[] = [
    { key: 'at', header: t('depotOps.pickups.fields.pickedUpAt'), cell: (row) => formatDateTime(row.pickedUpAt) },
    { key: 'order', header: t('depotOps.pickups.fields.order'), cell: (row) => row.orderNumber ?? '—' },
    { key: 'depot', header: t('depotOps.pickups.fields.depot'), cell: (row) => row.depot ?? '—' },
    { key: 'recipient', header: t('depotOps.pickups.fields.recipient'), cell: (row) => `${row.recipientName} (${t(`depotOps.pickups.roles.${row.recipientRole}`)})` },
    { key: 'identity', header: t('depotOps.pickups.fields.identity'), cell: (row) => (row.identityType ? t(`depotOps.pickups.identity.${row.identityType}`) : '—') },
    { key: 'status', header: t('depotOps.pickups.fields.status'), cell: (row) => `${t(`depotOps.pickups.status.${row.status}`)} · ${row.handed}/${row.handed + row.missing}${row.missingReason ? ` · ${row.missingReason}` : ''}` },
  ]

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{t('depotOps.pickups.due')}</h3>
        <DataTable columns={due} rows={query.data?.due ?? []} rowKey={(row) => row.id} isLoading={query.isPending} error={query.error} onRetry={() => void query.refetch()} emptyMessage={t('depotOps.pickups.emptyDue')} />
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{t('depotOps.pickups.done')}</h3>
        <DataTable columns={done} rows={query.data?.done ?? []} rowKey={(row) => row.id} isLoading={query.isPending} error={query.error} onRetry={() => void query.refetch()} emptyMessage={t('depotOps.pickups.emptyDone')} />
      </section>
    </div>
  )
}

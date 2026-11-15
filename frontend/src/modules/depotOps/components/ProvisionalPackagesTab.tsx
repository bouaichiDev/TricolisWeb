import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'
import { formatDateTime } from '@/shared/utils/format'

import { provisionalApi, type ProvisionalPackage, type ReconcileInput } from '../api/provisional.api'
import { ReconcileProvisionalDialog } from './ReconcileProvisionalDialog'

/**
 * Les colis sans fiche enregistrés aux dépôts : à rapprocher (par défaut) ou déjà rapprochés, avec le colis retenu.
 * Le rapprochement passe par `packages.reconcile_provisional` ; rien n'est rapproché automatiquement.
 */
export function ProvisionalPackagesTab() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const canReconcile = usePermission('packages.reconcile_provisional')
  const [status, setStatus] = useState<'pending' | 'reconciled'>('pending')
  const [selected, setSelected] = useState<ProvisionalPackage | null>(null)
  const list = useQuery({ queryKey: ['provisional-packages', status], queryFn: () => provisionalApi.list(status) })
  const reconcile = useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReconcileInput }) => provisionalApi.reconcile(id, input),
    onSuccess: () => { toast.success(t('depotOps.provisional.reconciled')); setSelected(null) },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => client.invalidateQueries({ queryKey: ['provisional-packages'] }),
  })

  const columns: Column<ProvisionalPackage>[] = [
    { key: 'barcode', header: t('depotOps.provisional.fields.barcode'), cell: (row) => <span className="font-mono">{row.barcode}</span> },
    { key: 'external', header: t('depotOps.provisional.fields.externalCode'), cell: (row) => row.externalCode ?? '—' },
    { key: 'depot', header: t('depotOps.provisional.fields.depot'), cell: (row) => row.depot?.name ?? '—' },
    { key: 'customer', header: t('depotOps.provisional.fields.customer'), cell: (row) => row.customer?.name ?? t('depotOps.provisional.unknownCustomer') },
    { key: 'reception', header: t('depotOps.provisional.fields.reception'), cell: (row) => row.reception?.externalNumber ?? '—' },
    { key: 'description', header: t('depotOps.provisional.fields.description'), cell: (row) => [row.description, row.reason].filter(Boolean).join(' · ') || '—' },
    { key: 'location', header: t('depotOps.provisional.fields.location'), cell: (row) => row.location ?? '—' },
    { key: 'createdAt', header: t('depotOps.provisional.fields.createdAt'), cell: (row) => formatDateTime(row.createdAt) },
    {
      key: 'action',
      header: '',
      cell: (row) => row.status === 'reconciled'
        ? <span className="font-mono text-sm">{row.package?.barcode ?? '—'}</span>
        : canReconcile ? <Button size="sm" onClick={() => setSelected(row)}>{t('depotOps.provisional.reconcile')}</Button> : null,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {(['pending', 'reconciled'] as const).map((value) => (
          <Button key={value} size="sm" variant={status === value ? 'default' : 'outline'} aria-pressed={status === value} onClick={() => setStatus(value)}>
            {t(`depotOps.provisional.status.${value}`)}
          </Button>
        ))}
      </div>
      <DataTable columns={columns} rows={list.data ?? []} rowKey={(row) => row.id} isLoading={list.isPending} error={list.error} onRetry={() => void list.refetch()} emptyMessage={t('depotOps.provisional.empty')} />
      <ReconcileProvisionalDialog
        key={selected?.id ?? 'none'}
        provisional={selected}
        isPending={reconcile.isPending}
        onOpenChange={(open) => { if (!open) setSelected(null) }}
        onSubmit={(input) => selected && reconcile.mutate({ id: selected.id, input })}
      />
    </div>
  )
}

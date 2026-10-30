import { useTranslation } from 'react-i18next'

import { DataTable, actionsColumn, type Column } from '@/shared/components/data/DataTable'
import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'

import type { ReceptionPackage } from '../types/reception'

interface ReceptionPackagesTableProps {
  rows: ReceptionPackage[]
  isLoading: boolean
  error: Error | null
  onRetry: () => void
  /** Absent : l'utilisateur ne peut pas constater, aucun bouton n'est rendu. */
  onCheck?: (link: ReceptionPackage) => void
}

/** Les colis attendus et leur constat : présence et état côte à côte. */
export function ReceptionPackagesTable({ rows, isLoading, error, onRetry, onCheck }: ReceptionPackagesTableProps) {
  const { t } = useTranslation()

  const columns: Column<ReceptionPackage>[] = [
    { key: 'barcode', header: t('receptions.packages.barcode'), cell: (row) => <span className="font-mono">{row.barcode ?? '—'}</span> },
    { key: 'order', header: t('receptions.packages.order'), cell: (row) => row.orderNumber ?? '—' },
    { key: 'presence', header: t('receptions.packages.presence'), cell: (row) => t(`receptions.presence.${row.presence}`) },
    { key: 'condition', header: t('receptions.packages.condition'), cell: (row) => t(`receptions.condition.${row.condition}`) },
    { key: 'comment', header: t('receptions.packages.comment'), cell: (row) => row.comment ?? '—' },
    { key: 'checked', header: t('receptions.packages.checkedAt'), cell: (row) => (row.checkedAt ? `${formatDateTime(row.checkedAt)} · ${row.checkedBy ?? ''}` : '—') },
  ]

  if (onCheck !== undefined) {
    columns.push(actionsColumn(t('common.actions'), (row) => (
      <Button size="sm" variant="outline" onClick={() => onCheck(row)}>{t('receptions.packages.check')}</Button>
    )))
  }

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      emptyMessage={t('receptions.packages.empty')}
    />
  )
}

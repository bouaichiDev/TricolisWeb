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

import { AddActivityDialog } from '../components/AddActivityDialog'
import { AnomalyBadge } from '../components/AnomalyBadge'
import { DriverTimeDetailsSheet } from '../components/DriverTimeDetailsSheet'
import { DriverTimeFilterBar } from '../components/DriverTimeFilterBar'
import { useDriverTimeFilters } from '../hooks/useDriverTimeFilters'
import { useDriverTimeList, useDriverTimesSettings } from '../hooks/useDriverTimes'
import type { DriverTimeRow } from '../types/driverTime'
import { formatMinutes } from '../utils/driverTimeFormat'

const dash = <span className="text-muted-foreground">—</span>

/**
 * Les temps des chauffeurs : services, pauses et attentes de l'organisation, leurs
 * anomalies, leur détail et leur correction. La règle de pause y reste présentée pour
 * ce qu'elle est : opérationnelle et provisoire, jamais un verdict de conformité.
 */
export function DriverTimesPage() {
  const { t } = useTranslation()
  const { filters, patch } = useDriverTimeFilters()
  const settings = useDriverTimesSettings()
  const { data, isPending, error, refetch } = useDriverTimeList(filters)
  // La ligne ouverte vit ici, pas dans la liste : corrigée, elle peut quitter « anomalies seulement ».
  const [selected, setSelected] = useState<DriverTimeRow | null>(null)
  const [adding, setAdding] = useState(false)

  const label = (code: string) => settings.data?.types.find((type) => type.code === code)?.label ?? code

  const columns: Column<DriverTimeRow>[] = [
    {
      key: 'driver',
      header: t('driverTimes.fields.driver'),
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.driverName ?? '—'}</span>
          <span className="text-xs text-muted-foreground">{row.driverCode}</span>
        </span>
      ),
    },
    { key: 'provider', header: t('driverTimes.fields.provider'), hideOnMobile: true, cell: (row) => row.providerName ?? dash },
    { key: 'tour', header: t('driverTimes.fields.tour'), hideOnMobile: true, cell: (row) => row.tourNumber ?? dash },
    { key: 'type', header: t('driverTimes.fields.type'), cell: (row) => label(row.type) },
    { key: 'start', header: t('driverTimes.fields.start'), cell: (row) => formatDateTime(row.officialStart) },
    { key: 'end', header: t('driverTimes.fields.end'), cell: (row) => (row.officialEnd ? formatDateTime(row.officialEnd) : t('driverTimes.open')) },
    { key: 'duration', header: t('driverTimes.fields.duration'), hideOnMobile: true, cell: (row) => (row.durationMinutes === null ? dash : formatMinutes(row.durationMinutes)) },
    { key: 'source', header: t('driverTimes.fields.source'), hideOnMobile: true, cell: (row) => t(`driverTimes.timeSource.${row.timeSource}`) },
    { key: 'anomaly', header: t('driverTimes.fields.anomaly'), cell: (row) => <AnomalyBadge anomaly={row.anomaly} /> },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('driverTimes.title')}
        description={t('driverTimes.subtitle')}
        actions={
          <PermissionGuard permission="drivers.correct_activities">
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden />
              {t('driverTimes.add')}
            </Button>
          </PermissionGuard>
        }
      />

      <Alert>
        <AlertDescription>{t('driverTimes.ruleNote')}</AlertDescription>
      </Alert>

      <DriverTimeFilterBar filters={filters} settings={settings.data} onChange={patch} />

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
        actions={(row) => (
          <RowActions actions={[{ key: 'view', icon: Eye, label: t('common.view'), onClick: () => setSelected(row) }]} />
        )}
        emptyMessage={t('driverTimes.empty')}
      />

      <DriverTimeDetailsSheet
        row={selected}
        settings={settings.data}
        onClose={() => setSelected(null)}
        onCorrected={(corrected) => setSelected((current) => (current === null ? null : { ...current, ...corrected }))}
      />

      <AddActivityDialog open={adding} settings={settings.data} onOpenChange={setAdding} />
    </div>
  )
}

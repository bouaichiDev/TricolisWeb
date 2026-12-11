import type { TFunction } from 'i18next'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { ListSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { DetailField } from '@/shared/components/layout/DetailField'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/shared/components/ui/sheet'
import { formatDateTime } from '@/shared/utils/format'

import { useActivityDay } from '../hooks/useDriverTimes'
import type { DriverTimeRow, DriverTimesSettings } from '../types/driverTime'
import { formatMinutes } from '../utils/driverTimeFormat'
import { AnomalyBadge } from './AnomalyBadge'
import { CorrectActivityDialog } from './CorrectActivityDialog'
import { DriverDaySummaryCard } from './DriverDaySummaryCard'
import { DriverTimeHistory } from './DriverTimeHistory'

interface DriverTimeDetailsSheetProps {
  row: DriverTimeRow | null
  settings?: DriverTimesSettings
  onClose: () => void
  onCorrected: (row: DriverTimeRow) => void
}

/** Le texte de l'alerte : la pause a le sien, une autre activité oubliée aussi. */
function anomalyText(row: DriverTimeRow, settings: DriverTimesSettings | undefined, t: TFunction) {
  if (row.anomaly === 'long_break') return t('driverTimes.anomaly.explain.long_break', { minutes: settings?.anomalies.longBreakMinutes })
  const isBreak = settings?.types.find((type) => type.code === row.type)?.role === 'break'

  return t(isBreak ? 'driverTimes.anomaly.explain.open_overnight' : 'driverTimes.anomaly.explain.open_overnight_activity')
}

/**
 * Le détail d'une activité : heures de l'appareil et heures officielles avec leur
 * source, résumé du jour de travail, historique des corrections. L'anomalie alerte ;
 * rien n'est corrigé sans un responsable, son motif et l'audit.
 */
export function DriverTimeDetailsSheet({ row, settings, onClose, onCorrected }: DriverTimeDetailsSheetProps) {
  const { t } = useTranslation()
  const [correcting, setCorrecting] = useState(false)
  const day = useActivityDay(row)
  const typeLabel = settings?.types.find((type) => type.code === row?.type)?.label ?? row?.type ?? ''

  return (
    <Sheet open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {row ? (
          <>
            <SheetHeader>
              <SheetTitle>{t('driverTimes.details.title', { type: typeLabel, driver: row.driverName ?? row.driverCode ?? '' })}</SheetTitle>
              <SheetDescription>{row.providerName ?? ''}{row.tourNumber ? ` · ${row.tourNumber}` : ''}</SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-6 px-4 pb-6">
              {row.anomaly ? (
                <Alert>
                  <AlertDescription className="flex flex-col gap-2">
                    <AnomalyBadge anomaly={row.anomaly} />
                    <span>{anomalyText(row, settings, t)}</span>
                  </AlertDescription>
                </Alert>
              ) : null}

              <section className="flex flex-col gap-2" aria-labelledby="driver-time-hours">
                <div className="flex items-center justify-between gap-3">
                  <h3 id="driver-time-hours" className="text-sm font-semibold">{t('driverTimes.details.times')}</h3>
                  <PermissionGuard permission="drivers.correct_activities">
                    <Button size="sm" variant="outline" onClick={() => setCorrecting(true)}>
                      <Pencil className="size-4" aria-hidden />
                      {t('driverTimes.details.correct')}
                    </Button>
                  </PermissionGuard>
                </div>
                <dl className="grid gap-x-8 sm:grid-cols-2">
                  <DetailField label={t('driverTimes.details.official')}>
                    {formatDateTime(row.officialStart)} → {row.officialEnd ? formatDateTime(row.officialEnd) : t('driverTimes.open')}
                  </DetailField>
                  <DetailField label={t('driverTimes.details.device')}>
                    {row.startedAtDevice ? `${formatDateTime(row.startedAtDevice)} → ${row.endedAtDevice ? formatDateTime(row.endedAtDevice) : '…'}` : null}
                  </DetailField>
                  <DetailField label={t('driverTimes.details.received')}>
                    {formatDateTime(row.startedAt)} → {row.endedAt ? formatDateTime(row.endedAt) : '…'}
                  </DetailField>
                  <DetailField label={t('driverTimes.fields.source')}>{t(`driverTimes.timeSource.${row.timeSource}`)}</DetailField>
                  <DetailField label={t('driverTimes.fields.duration')}>
                    {row.durationMinutes === null ? null : formatMinutes(row.durationMinutes)}
                  </DetailField>
                  {row.corrected ? (
                    <DetailField label={t('driverTimes.details.corrected')}>{row.correctionReason}</DetailField>
                  ) : null}
                </dl>
              </section>

              {day.isPending ? <ListSkeleton rows={3} /> : null}
              {day.error ? <p role="alert" className="text-sm text-destructive">{day.error.message}</p> : null}
              {day.data ? <DriverDaySummaryCard day={day.data} settings={settings} /> : null}
              {!day.isPending && !day.error && !day.data ? <p className="text-sm text-muted-foreground">{t('driverTimes.summary.unavailable')}</p> : null}

              <DriverTimeHistory activityId={row.id} settings={settings} />
            </div>

            {correcting ? (
              <CorrectActivityDialog
                row={row}
                typeLabel={typeLabel}
                onClose={() => setCorrecting(false)}
                onCorrected={onCorrected}
              />
            ) : null}
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

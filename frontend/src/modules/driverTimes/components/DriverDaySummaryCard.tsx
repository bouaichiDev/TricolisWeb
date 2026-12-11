import { useTranslation } from 'react-i18next'

import { DetailField } from '@/shared/components/layout/DetailField'
import { formatDate } from '@/shared/utils/format'

import type { DriverDaySummary, DriverTimesSettings } from '../types/driverTime'
import { formatMinutes } from '../utils/driverTimeFormat'

/**
 * Le résumé d'un jour de travail : service, pauses (dont courtes), attentes,
 * prestations et conduite déduite. Les rôles viennent des réglages servis, aucun
 * code n'est écrit ici. Le rappel se dit rappel : jamais un verdict de conformité.
 */
export function DriverDaySummaryCard({ day, settings }: { day: DriverDaySummary; settings?: DriverTimesSettings }) {
  const { t } = useTranslation()
  const types = settings?.types ?? []
  const sum = (codes: string[]) => codes.reduce((total, code) => total + (day.minutes[code] ?? 0), 0)
  const work = sum(types.filter((type) => type.role === 'work').map((type) => type.code))
  const breaks = sum(types.filter((type) => type.role === 'break').map((type) => type.code))
  const waiting = sum(types.filter((type) => type.exclusive && type.role !== 'break').map((type) => type.code))

  return (
    <section className="flex flex-col gap-2" aria-labelledby="driver-day-summary">
      <h3 id="driver-day-summary" className="text-sm font-semibold">
        {t('driverTimes.summary.title', { date: formatDate(`${day.date}T12:00:00`) })}
      </h3>
      <dl className="grid gap-x-8 sm:grid-cols-2">
        <DetailField label={t('driverTimes.summary.work')}>{formatMinutes(work)}</DetailField>
        <DetailField label={t('driverTimes.summary.breaks')}>{formatMinutes(breaks)}</DetailField>
        <DetailField label={t('driverTimes.summary.shortBreaks')}>{formatMinutes(day.shortBreakMinutes)}</DetailField>
        <DetailField label={t('driverTimes.summary.waiting')}>{formatMinutes(waiting)}</DetailField>
        <DetailField label={t('driverTimes.summary.service')}>{formatMinutes(day.serviceMinutes)}</DetailField>
        <DetailField label={t('driverTimes.summary.drivingAndOther')}>{formatMinutes(day.drivingAndOtherMinutes)}</DetailField>
        <DetailField label={t('driverTimes.summary.workedWithoutBreak')}>{formatMinutes(day.breakRule.workedWithoutBreakMinutes)}</DetailField>
        <DetailField label={t('driverTimes.summary.anomalies')}>{String(day.anomalyCount)}</DetailField>
      </dl>
      {day.breakRule.due ? (
        <p className="text-sm text-warning">
          {t('driverTimes.summary.reminderDue', { duration: day.breakRule.durationMinutes, after: day.breakRule.afterMinutes })}
        </p>
      ) : null}
    </section>
  )
}

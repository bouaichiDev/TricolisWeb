import { useTranslation } from 'react-i18next'

import { diffAuditValues } from '@/modules/audit/types/auditLog'
import { ListSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { formatDateTime } from '@/shared/utils/format'

import { useActivityHistory } from '../hooks/useDriverTimes'
import type { DriverTimesSettings } from '../types/driverTime'

/** Un instant se lit à l'heure du poste ; un type ou une source, par son libellé ; rien, par un tiret. */
function useValueLabel(settings?: DriverTimesSettings) {
  const { t } = useTranslation()

  return (key: string, value: unknown): string => {
    if (value === null || value === undefined) return '—'
    if (key === 'officialStart' || key === 'officialEnd') return formatDateTime(String(value))
    if (key === 'type') return settings?.types.find((type) => type.code === value)?.label ?? String(value)
    if (key === 'source' || key === 'timeSource') return t(`driverTimes.timeSource.${String(value)}`, { defaultValue: String(value) })
    return String(value)
  }
}

/**
 * L'historique d'une activité, tel que l'audit l'a retenu : qui, quand, pourquoi,
 * et les valeurs avant et après. Le motif a sa ligne : il n'est pas une valeur modifiée.
 */
export function DriverTimeHistory({ activityId, settings }: { activityId: string; settings?: DriverTimesSettings }) {
  const { t } = useTranslation()
  const label = useValueLabel(settings)
  const { data, isPending, error } = useActivityHistory(activityId)

  return (
    <section className="flex flex-col gap-3" aria-labelledby="driver-time-history">
      <h3 id="driver-time-history" className="text-sm font-semibold">{t('driverTimes.history.title')}</h3>

      {isPending ? <ListSkeleton rows={2} /> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null}
      {data?.length === 0 ? <p className="text-sm text-muted-foreground">{t('driverTimes.history.empty')}</p> : null}

      {(data ?? []).map((entry) => (
        <article key={entry.id} className="flex flex-col gap-2 rounded-lg border p-3">
          <p className="text-sm font-medium">{t(`driverTimes.history.actions.${entry.action}`, { defaultValue: entry.action })}</p>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{entry.userName ?? t('driverTimes.history.system')}</span>
            {' · '}
            {formatDateTime(entry.createdAt)}
          </p>
          {entry.reason ? (
            <p className="text-sm">
              <span className="text-muted-foreground">{t('driverTimes.history.reason')} : </span>
              <span>{entry.reason}</span>
            </p>
          ) : null}
          <ul className="flex flex-col divide-y rounded-md border">
            {diffAuditValues(entry).filter((change) => change.key !== 'reason').map((change) => (
              <li key={change.key} className="flex flex-col gap-0.5 p-2">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t(`driverTimes.history.fields.${change.key}`, { defaultValue: change.key })}
                </span>
                <span className="text-sm text-destructive line-through">{label(change.key, change.before)}</span>
                <span className="text-sm">{label(change.key, change.after)}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  )
}

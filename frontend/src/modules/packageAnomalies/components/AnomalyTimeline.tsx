import { useTranslation } from 'react-i18next'

import { diffAuditValues, formatAuditValue } from '@/modules/audit/types/auditLog'
import { formatDateTime } from '@/shared/utils/format'

import type { AnomalyHistoryEntry, PackageAnomalySettings } from '../types/packageAnomaly'
import { RegionCard } from './RegionCard'

const PACKAGE_ANOMALY = 'package_anomaly'
/** Des identifiants et des détails bruts : l'audit les garde, la ligne de temps ne les récite pas. */
const TECHNICAL = /(Id|Ids|Lines)$|^reason$/

interface EntryProps {
  entry: AnomalyHistoryEntry
  settings?: PackageAnomalySettings
}

/** Une entrée : le geste audité (qui, quand, motif, avant et après) ou l'étape de suivi publiée. */
function Entry({ entry, settings }: EntryProps) {
  const { t } = useTranslation()
  const when = formatDateTime(entry.at)
  const changes = entry.kind === 'audit'
    ? diffAuditValues({ oldValues: entry.oldValues ?? null, newValues: entry.newValues ?? null }).filter((change) => !TECHNICAL.test(change.key))
    : []

  /** Statut et type d'une anomalie se lisent par leur libellé ; le reste, tel que l'audit l'a retenu. */
  const display = (key: string, value: unknown): string => {
    if (entry.entityType === PACKAGE_ANOMALY && key === 'status') return settings?.statuses.find((status) => status.code === value)?.label ?? formatAuditValue(value)
    if (entry.entityType === PACKAGE_ANOMALY && key === 'type') return settings?.types.find((type) => type.code === value)?.label ?? formatAuditValue(value)
    if (key === 'via' || key === 'stockEffect' || key === 'source' || key === 'origin') return t(`packageAnomalies.history.values.${key}.${String(value)}`, { defaultValue: formatAuditValue(value) })

    return formatAuditValue(value)
  }

  return (
    <li className="relative border-l pl-4">
      <span className="absolute -left-1 top-1.5 size-2 rounded-full bg-primary" aria-hidden />
      <article className="flex flex-col gap-1 pb-4 text-sm">
        <p className="font-medium">
          {t(`packageAnomalies.history.actions.${entry.action}`, { defaultValue: t(`auditActions.${entry.action}`, { defaultValue: entry.action }) })}
        </p>
        <p className="text-xs text-muted-foreground">
          {entry.kind === 'tracking' ? `${t('packageAnomalies.history.tracking')} · ${when}` : `${entry.userName ?? t('packageAnomalies.history.system')} · ${when}`}
        </p>
        {entry.description ? <p>{entry.description}</p> : null}
        {entry.reason ? <p><span className="text-muted-foreground">{t('packageAnomalies.fields.reason')} : </span>{entry.reason}</p> : null}
        {changes.length > 0 ? (
          <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {changes.map((change) => (
              <li key={change.key}>
                {t(`packageAnomalies.history.fields.${change.key}`, { defaultValue: change.key })} : {change.before === undefined ? '' : `${display(change.key, change.before)} → `}{display(change.key, change.after)}
              </li>
            ))}
          </ul>
        ) : null}
      </article>
    </li>
  )
}

/** L'histoire du colis en une ligne de temps, la plus récente d'abord, servie par le serveur. */
export function AnomalyTimeline({ entries, settings }: { entries: AnomalyHistoryEntry[]; settings?: PackageAnomalySettings }) {
  const { t } = useTranslation()

  return (
    <RegionCard title={t('packageAnomalies.sections.history')}>
      {entries.length === 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.history.empty')}</p> : (
        <ol className="flex flex-col">
          {entries.map((entry) => <Entry key={`${entry.kind}-${entry.id}`} entry={entry} settings={settings} />)}
        </ol>
      )}
    </RegionCard>
  )
}

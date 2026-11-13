import { useTranslation } from 'react-i18next'

import { diffAuditValues, formatAuditValue } from '@/modules/audit/types/auditLog'
import { RegionCard } from '@/modules/packageAnomalies/components/RegionCard'
import { formatDateTime } from '@/shared/utils/format'

import type { CollectionHistoryEntry, CollectionSettings } from '../types/collection'

/** Identifiants et horodatages bruts : l'audit les garde, la ligne de temps ne les récite pas. */
const TECHNICAL = /(Id|Ids|By|At|AtDevice)$|^(id|organizationId)$/

interface TimelineProps {
  entries: CollectionHistoryEntry[]
  settings?: CollectionSettings
  isLoading?: boolean
}

function Entry({ entry, settings }: { entry: CollectionHistoryEntry; settings?: CollectionSettings }) {
  const { t } = useTranslation()
  const changes = diffAuditValues({ oldValues: entry.oldValues, newValues: entry.newValues }).filter((change) => !TECHNICAL.test(change.key))
  const statuses = entry.entityType === 'collection_declaration' ? settings?.declarationStatuses : settings?.statuses

  /** Un statut se lit par son libellé ; le reste tel que l'audit l'a retenu. */
  const display = (key: string, value: unknown) =>
    key === 'status' ? (statuses?.find((status) => status.code === value)?.label ?? formatAuditValue(value)) : formatAuditValue(value)

  return (
    <li className="relative border-l pl-4">
      <span className="absolute -left-1 top-1.5 size-2 rounded-full bg-primary" aria-hidden />
      <article className="flex flex-col gap-1 pb-4 text-sm">
        <p className="font-medium">{t(`collections.history.actions.${entry.action}`, { defaultValue: entry.action })}</p>
        <p className="text-xs text-muted-foreground">{`${entry.userName ?? t('collections.history.system')} · ${formatDateTime(entry.createdAt)}`}</p>
        {changes.length > 0 ? (
          <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {changes.map((change) => (
              <li key={change.key}>
                {t(`collections.history.fields.${change.key}`, { defaultValue: change.key })} : {change.before === undefined ? '' : `${display(change.key, change.before)} → `}{display(change.key, change.after)}
              </li>
            ))}
          </ul>
        ) : null}
      </article>
    </li>
  )
}

/** L'histoire de l'encaissement et de ses déclarations, la plus ancienne d'abord. */
export function CollectionTimeline({ entries, settings, isLoading = false }: TimelineProps) {
  const { t } = useTranslation()

  return (
    <RegionCard title={t('collections.sections.history')}>
      {isLoading ? <p className="text-sm text-muted-foreground">{t('common.loading')}</p> : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('collections.history.empty')}</p>
      ) : (
        <ol className="flex flex-col">
          {entries.map((entry) => <Entry key={entry.id} entry={entry} settings={settings} />)}
        </ol>
      )}
    </RegionCard>
  )
}

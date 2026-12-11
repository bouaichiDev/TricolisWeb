import { useTranslation } from 'react-i18next'

import { formatDateTime } from '@/shared/utils/format'

import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { RegionCard } from './RegionCard'

/** Le journal d'enquête, et le passage du colis dans les retours de tournée. */
export function AnomalyInvestigation({ anomaly }: { anomaly: PackageAnomalyDetail }) {
  const { t } = useTranslation()

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <RegionCard title={t('packageAnomalies.sections.investigation')}>
        {anomaly.notes.length === 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.investigation.empty')}</p> : null}
        {anomaly.notes.map((note) => (
          <article key={note.id} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
            <p className="whitespace-pre-wrap">{note.note}</p>
            <p className="text-xs text-muted-foreground">{[note.author?.name, formatDateTime(note.createdAt)].filter(Boolean).join(' · ')}</p>
          </article>
        ))}
      </RegionCard>

      <RegionCard title={t('packageAnomalies.sections.returns')}>
        {anomaly.returnLines.length === 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.returns.empty')}</p> : null}
        {anomaly.returnLines.map((line) => (
          <article key={line.id} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{line.tourNumber}</span>
              {line.missing ? <span className="text-warning">{t('packageAnomalies.returns.missing')}</span> : null}
            </p>
            {line.unloadedAt ? <p className="text-muted-foreground">{t('packageAnomalies.returns.unloaded', { at: formatDateTime(line.unloadedAt) })}</p> : null}
            {line.confirmedAt ? <p className="text-muted-foreground">{t('packageAnomalies.returns.confirmed', { at: formatDateTime(line.confirmedAt) })}</p> : null}
            {line.confirmReason ? <p>{line.confirmReason}</p> : null}
            {line.locationCode ? <p className="text-muted-foreground">{line.locationCode}</p> : null}
          </article>
        ))}
      </RegionCard>
    </div>
  )
}

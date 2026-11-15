import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { formatDateTime } from '@/shared/utils/format'

import { labelPrintsApi } from '../api/labelPrints.api'

/** L'historique d'impression des étiquettes d'un colis : quand, qui, format, motif, et l'issue telle que déclarée. */
export function LabelPrintsPanel({ packageId }: { packageId: string }) {
  const { t } = useTranslation()
  const list = useQuery({ queryKey: ['label-prints', 'package', packageId], queryFn: () => labelPrintsApi.list('package', packageId) })
  const rows = list.data ?? []

  return (
    <section className="flex flex-col gap-2" aria-label={t('packages.labelPrints.title')}>
      <h3 className="text-sm font-semibold">{t('packages.labelPrints.title')}</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t('packages.labelPrints.empty')}</p> : (
        <ul className="divide-y text-sm">
          {rows.map((row) => (
            <li key={row.id} className="py-2">
              <span>{formatDateTime(row.printedAt)}</span>
              <span className="text-muted-foreground"> · {[row.printedBy, row.format, t(`packages.labelPrints.reasons.${row.reason}`, { defaultValue: row.reason }),
                t(`packages.labelPrints.outcomes.${row.outcome}`, { defaultValue: row.outcome }), row.error].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

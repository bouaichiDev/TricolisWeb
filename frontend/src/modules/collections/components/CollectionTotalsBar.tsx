import { useTranslation } from 'react-i18next'

import { formatMoney } from '@/shared/utils/format'

import type { CollectionSummary } from '../types/collection'

const AMOUNTS = ['expected', 'declared', 'validated', 'remaining'] as const

/**
 * Totaux des encaissements filtrés, une ligne par devise : deux devises ne s'additionnent jamais.
 * Le déclaré est provisoire tant qu'il n'est pas validé, l'écran le dit.
 */
export function CollectionTotalsBar({ summary }: { summary?: CollectionSummary }) {
  const { t } = useTranslation()

  return (
    <section aria-label={t('collections.totals.title')} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span>{t('collections.totals.count', { count: summary?.count ?? 0 })}</span>
        <span>{t('collections.totals.pendingReview', { count: summary?.pendingReview ?? 0 })}</span>
        <span>{t('collections.totals.gaps', { count: summary?.gaps ?? 0 })}</span>
        <span>{t('collections.totals.possibleDuplicates', { count: summary?.possibleDuplicates ?? 0 })}</span>
      </div>
      {summary === undefined || summary.totals.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('collections.totals.none')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-medium">{t('collections.fields.currency')}</th>
              {AMOUNTS.map((key) => <th key={key} className="py-1 text-right font-medium">{t(`collections.fields.${key}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {summary.totals.map((line) => (
              <tr key={line.currencyCode} data-testid={`totals-${line.currencyCode}`}>
                <td className="py-1 font-medium">{line.currencyCode} <span className="text-muted-foreground">({line.count})</span></td>
                {AMOUNTS.map((key) => <td key={key} className="py-1 text-right tabular-nums">{formatMoney(line[key], line.currencyCode)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-muted-foreground">{t('collections.provisionalNote')}</p>
    </section>
  )
}

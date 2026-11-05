import { useTranslation } from 'react-i18next'

import { formatDateTime } from '@/shared/utils/format'

import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { RegionCard } from './RegionCard'

/**
 * Où en est le stock d'un colis retrouvé, dit clairement : rien à réintégrer, en attente de sa confirmation,
 * réintégrable, ou déjà réintégré, avec qui, quand, où et pourquoi. Sans correction approuvée ni réintégration, la
 * section n'a rien à dire.
 */
export function AnomalyReintegration({ anomaly }: { anomaly: PackageAnomalyDetail }) {
  const { t } = useTranslation()
  const { state, articles, done } = anomaly.reintegration

  if (state === 'none') return null

  return (
    <RegionCard title={t('packageAnomalies.sections.reintegration')} description={t(`packageAnomalies.reintegration.state.${state}`)}>
      {articles.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm">
          {articles.map((article) => (
            <li key={article.stockItemId}>{t('packageAnomalies.reintegration.articleLine', { article: article.articleCode ?? article.description, quantity: article.quantity })}</li>
          ))}
        </ul>
      ) : null}
      {done.map((row) => (
        <article key={row.id} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
          <p className="font-medium">{t('packageAnomalies.reintegration.doneLine', { article: row.articleCode, quantity: row.quantity, location: row.locationCode })}</p>
          <p className="text-xs text-muted-foreground">{[row.authorName, formatDateTime(row.createdAt)].filter(Boolean).join(' · ')}</p>
          <p>{row.reason}</p>
        </article>
      ))}
    </RegionCard>
  )
}

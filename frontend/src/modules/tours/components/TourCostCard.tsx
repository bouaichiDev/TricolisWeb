import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionCard } from '@/shared/components/layout/SectionCard'
import { usePermission } from '@/shared/hooks/usePermission'
import { cn } from '@/shared/utils/cn'
import { formatMoney } from '@/shared/utils/format'

import { useTourCost } from '../hooks/useTourCost'
import { TourCostLines } from './TourCostLines'

/**
 * Coût et marge estimés d’une tournée.
 *
 * Réservée à `resources.costs.view` : sans elle la carte n’existe pas et rien
 * n’est demandé. Un chiffre d’affaires ou une marge inconnus montrent « — », et
 * les avertissements du serveur disent ce qui manque à l’estimation.
 */
export function TourCostCard({ tourId }: { tourId: string }) {
  const { t } = useTranslation()
  const canView = usePermission('resources.costs.view')
  const { data } = useTourCost(tourId, canView)

  if (!canView || !data) return null

  const money = (value: string | null) => (value === null ? '—' : formatMoney(value, data.currency))
  const negative = data.margin !== null && Number.parseFloat(data.margin) < 0

  return (
    <SectionCard title={t('tours.cost.title')} description={t('tours.cost.hint')}>
      <div className="flex flex-col gap-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Figure label={t('tours.cost.total')} testId="tour-total" value={money(data.total)} />
          <Figure label={t('tours.cost.revenue')} testId="tour-revenue" value={money(data.revenue)} />
          <Figure
            label={t('tours.cost.margin')}
            testId="tour-margin"
            value={money(data.margin)}
            className={cn(negative && 'text-destructive')}
          />
        </dl>

        {data.warnings.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {data.warnings.map((warning) => (
              <li key={warning} role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 p-2 text-sm">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                {warning}
              </li>
            ))}
          </ul>
        ) : null}

        {data.lines.length > 0 ? <TourCostLines lines={data.lines} currency={data.currency} /> : null}
      </div>
    </SectionCard>
  )
}

function Figure({ label, value, testId, className }: { label: string; value: string; testId: string; className?: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd data-testid={testId} className={cn('mt-1 text-lg font-semibold', className)}>
        {value}
      </dd>
    </div>
  )
}

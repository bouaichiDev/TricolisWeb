import { useTranslation } from 'react-i18next'

import { formatMoney, formatRate } from '@/shared/utils/format'

import type { TourCostLine } from '../types/tourCost'

/**
 * Lignes d’une estimation. Une ligne exclue du total montre « — » : zéro laisserait croire à une ressource gratuite.
 * Le taux garde ses décimales (jusqu’à quatre, comme le coût saisi) : arrondi à deux, quantité × taux ≠ montant.
 */
export function TourCostLines({ lines, currency }: { lines: TourCostLine[]; currency: string }) {
  const { t } = useTranslation()

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
          <th className="py-2 pr-2 font-semibold">{t('tours.cost.resource')}</th>
          <th className="py-2 pr-2 font-semibold">{t('tours.cost.costType')}</th>
          <th className="py-2 pr-2 text-right font-semibold">{t('tours.cost.quantity')}</th>
          <th className="py-2 pr-2 text-right font-semibold">{t('tours.cost.rate')}</th>
          <th className="py-2 text-right font-semibold">{t('tours.cost.amount')}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={`${line.resourceType}-${line.resourceId}-${line.costType}`} className="border-b last:border-0">
            <td className="py-2 pr-2">{t(`tours.cost.resourceTypes.${line.resourceType}`)}</td>
            <td className="py-2 pr-2">{t(`resources.costs.types.${line.costType}`)}</td>
            <td className="py-2 pr-2 text-right">{line.quantity ?? '—'}</td>
            <td className="py-2 pr-2 text-right">{formatRate(line.rate, currency)}</td>
            <td className="py-2 text-right">{line.amount === null ? '—' : formatMoney(line.amount, currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

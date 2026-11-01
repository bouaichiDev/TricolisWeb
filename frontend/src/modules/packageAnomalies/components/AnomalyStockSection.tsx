import { useTranslation } from 'react-i18next'

import { Badge } from '@/shared/components/ui/badge'

import type { PackageAnomalyDetail } from '../types/packageAnomaly'
import { RegionCard } from './RegionCard'

const value = (figure: string | null) => figure ?? '—'

/**
 * Ce qui est disponible : la vue opérationnelle du dépôt (celle de l'appareil), puis les soldes
 * comptables des articles du colis, tels quels. L'anomalie n'y change rien ; ce qu'une correction
 * approuvée en a déjà retiré se lit à part : le retour du colis ne le recrédite pas.
 */
export function AnomalyStockSection({ anomaly }: { anomaly: PackageAnomalyDetail }) {
  const { t } = useTranslation()
  const { operational, lines } = anomaly.stock

  return (
    <RegionCard title={t('packageAnomalies.sections.stock')} description={t('packageAnomalies.stock.hint')}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{t(operational.available ? 'packageAnomalies.stock.inDepot' : 'packageAnomalies.stock.outOfDepot')}</Badge>
        {operational.heldByAnomaly ? <Badge variant="outline" className="bg-warning/15 text-warning border-warning/30">{t('packageAnomalies.stock.held')}</Badge> : null}
        {operational.locationCode ? <span className="text-sm text-muted-foreground">{t('packageAnomalies.stock.location', { code: operational.locationCode })}</span> : null}
      </div>

      {lines.length === 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.stock.noLines')}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{t('packageAnomalies.stock.caption')}</caption>
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">{t('packageAnomalies.stock.article')}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t('packageAnomalies.stock.inPackage')}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t('packageAnomalies.stock.state')}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t('packageAnomalies.stock.onHand')}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t('packageAnomalies.stock.reserved')}</th>
                <th scope="col" className="py-2 font-medium">{t('packageAnomalies.stock.available')}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.orderLineId} className="border-b last:border-0">
                  <td className="py-2 pr-4">
                    <span className="flex flex-col">
                      <span className="font-medium">{line.articleCode ?? line.name}</span>
                      {line.articleCode && line.name ? <span className="text-xs text-muted-foreground">{line.name}</span> : null}
                    </span>
                  </td>
                  <td className="py-2 pr-4">{line.quantity}</td>
                  <td className="py-2 pr-4">
                    <span className="flex flex-col">
                      <span>{t(`packageAnomalies.stock.states.${line.state}`)}</span>
                      {line.approvedQuantity ? <span className="text-xs text-muted-foreground">{t('packageAnomalies.stock.lineApproved', { quantity: line.approvedQuantity })}</span> : null}
                    </span>
                  </td>
                  <td className="py-2 pr-4">{value(line.quantityOnHand)}</td>
                  <td className="py-2 pr-4">{value(line.reservedQuantity)}</td>
                  <td className="py-2">{value(line.availableQuantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {anomaly.approvedRegularization.length > 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.stock.approvedNote')}</p> : null}
    </RegionCard>
  )
}

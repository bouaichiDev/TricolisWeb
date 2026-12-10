import { useTranslation } from 'react-i18next'

import { useMeasurementUnitList } from '@/modules/measurementUnits/hooks/useMeasurementUnits'
import { usePermission } from '@/shared/hooks/usePermission'

/**
 * Capacité nette de la tournée : celle du véhicule et des remorques, moins la
 * place des engins embarqués. Les valeurs sont celles du serveur (4 décimales) ;
 * le symbole vient du référentiel des unités, dont la lecture peut manquer.
 */
export function NetCapacities({ capacities }: { capacities: Record<string, string> }) {
  const { t } = useTranslation()
  const canReadUnits = usePermission('vehicles.view')
  const units = useMeasurementUnitList({ page: 1, perPage: 100 }, canReadUnits)

  const known = new Map((units.data?.data ?? []).map((unit) => [unit.code, unit]))
  const entries = Object.entries(capacities)

  if (entries.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t('tours.combination.netCapacity')}</h3>
      <dl className="grid gap-3 sm:grid-cols-4">
        {entries.map(([code, value]) => {
          const unit = known.get(code)

          return (
            <div key={code} className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">{unit?.name ?? code}</dt>
              <dd className="text-base font-semibold">
                {/* Number() retire les décimales de remplissage : « 15500.0000 » se lit « 15500 ». */}
                {Number(value)} {unit?.symbol ?? ''}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

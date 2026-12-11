import { useTranslation } from 'react-i18next'

import { formatRate } from '@/shared/utils/format'

import type { ResourceHistoryView } from '../types/history'
import { ValidityText } from './ValidityText'

/** Les colonnes qui ne sont que des identifiants n’ont pas de sens à l’écran. */
const isIdentifier = (key: string) => key.endsWith('Id')

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

/** Ce qui valait ce jour-là : caractéristiques, aptitudes, capacités et, avec le droit, coûts. */
export function ResourceHistoryDetails({ view }: { view: ResourceHistoryView }) {
  const { t } = useTranslation()
  const characteristics = Object.entries(view.characteristics).filter(([key, value]) => !isIdentifier(key) && value !== null)
  const capacities = Object.entries(view.capacities)
  const row = 'flex items-center justify-between gap-2 rounded-lg border p-2 text-sm'

  return (
    <div className="flex flex-col gap-6">
      <Block title={t('resources.history.characteristics')}>
        <dl className="grid gap-2 sm:grid-cols-2">
          {characteristics.map(([key, value]) => (
            <div key={key} className={row}>
              <dt className="text-muted-foreground">{t(`resources.history.fields.${key}`, { defaultValue: key })}</dt>
              <dd className="font-medium">{String(value)}</dd>
            </div>
          ))}
        </dl>
      </Block>

      <Block title={t('resources.qualifications.title')}>
        <ul className="flex flex-col gap-2">
          {view.qualifications.length === 0 ? (
            <li className="text-sm text-muted-foreground">{t('resources.qualifications.empty')}</li>
          ) : null}
          {view.qualifications.map((grant) => (
            <li key={grant.qualificationId} className={row}>
              <span className="font-medium">{grant.name}</span>
              <span className="text-muted-foreground">
                <ValidityText validFrom={grant.validFrom} validTo={grant.validTo} />
              </span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title={t('resources.capacities.title')}>
        <ul className="flex flex-col gap-2">
          {capacities.length === 0 ? <li className="text-sm text-muted-foreground">{t('resources.capacities.empty')}</li> : null}
          {capacities.map(([unit, value]) => (
            <li key={unit} className={row}>
              <span>{t(`resources.history.units.${unit}`, { defaultValue: unit })}</span>
              <span className="font-medium">{Number.parseFloat(value)}</span>
            </li>
          ))}
        </ul>
      </Block>

      {view.costs.length > 0 ? (
        <Block title={t('resources.costs.title')}>
          <ul className="flex flex-col gap-2">
            {view.costs.map((cost) => (
              <li key={cost.id} className={row}>
                <span className="font-medium">
                  {t(`resources.costs.types.${cost.costType}`)} : {formatRate(cost.amount, cost.currencyCode)}
                </span>
                <span className="text-muted-foreground">
                  <ValidityText validFrom={cost.validFrom} validTo={cost.validTo} />
                </span>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
    </div>
  )
}

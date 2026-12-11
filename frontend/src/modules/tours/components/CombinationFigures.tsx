import { useTranslation } from 'react-i18next'

import type { TourCombination } from '../types/tour'

const dash = '—'

/** Capacités puis dimensions de l'ensemble roulant ; une valeur inconnue s'affiche « — ». */
export function CombinationFigures({ combination }: { combination: TourCombination }) {
  const { t } = useTranslation()

  const show = (value: number | string | null, unit: string) =>
    value === null ? dash : `${value} ${unit}`

  const items: [string, string][] = [
    [t('tours.combination.payload'), show(combination.payloadKg, 'kg')],
    [t('tours.combination.volume'), show(combination.volumeM3, 'm³')],
    [t('tours.combination.pallets'), t('tours.combination.palletCount', { count: combination.pallets })],
    [t('fleet.fields.floorLengthM'), show(combination.floorLengthM, 'm')],
    [t('fleet.fields.grossWeightKg'), show(combination.grossWeightKg, 'kg')],
    [t('fleet.fields.axleWeightKg'), show(combination.axleWeightKg, 'kg')],
    [t('fleet.fields.lengthM'), show(combination.lengthM, 'm')],
    [t('fleet.fields.widthM'), show(combination.widthM, 'm')],
    [t('fleet.fields.heightM'), show(combination.heightM, 'm')],
  ]

  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-base font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

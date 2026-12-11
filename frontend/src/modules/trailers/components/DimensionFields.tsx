import type { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { TextField } from '@/shared/components/form/TextField'

import type { DimensionKey } from './dimensionSchema'

type DimensionValues = Record<DimensionKey, string>

/**
 * Poids et dimensions d'un moyen de transport, tous facultatifs.
 *
 * Partagé par le véhicule et la remorque : les libellés viennent de `fleet`.
 */
export function DimensionFields<T extends DimensionValues>({ form }: { form: UseFormReturn<T> }) {
  const { t } = useTranslation()
  const typed = form as unknown as UseFormReturn<DimensionValues>

  return (
    <>
      <TextField form={typed} name="grossWeightKg" type="number" label={t('fleet.fields.grossWeightKg')} />
      <TextField form={typed} name="lengthM" type="number" label={t('fleet.fields.lengthM')} />
      <TextField form={typed} name="widthM" type="number" label={t('fleet.fields.widthM')} />
      <TextField form={typed} name="heightM" type="number" label={t('fleet.fields.heightM')} />
      <TextField form={typed} name="floorLengthM" type="number" label={t('fleet.fields.floorLengthM')} />
    </>
  )
}

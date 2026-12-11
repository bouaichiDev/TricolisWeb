import type { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { CouplingSelect } from '@/modules/trailers/components/CouplingSelect'
import { DimensionFields } from '@/modules/trailers/components/DimensionFields'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { TextField } from '@/shared/components/form/TextField'
import { SectionCard } from '@/shared/components/layout/SectionCard'

import { LICENSE_CATEGORIES, NONE, type VehicleFormValues } from './vehicleSchema'

/** Permis, attelage, poids et dimensions d'un véhicule : tout est facultatif. */
export function VehicleTransportFields({ form }: { form: UseFormReturn<VehicleFormValues> }) {
  const { t } = useTranslation()
  const set = (name: 'licenseCategory' | 'couplingType') => (value: string) =>
    form.setValue(name, value, { shouldDirty: true, shouldValidate: true })

  return (
    <SectionCard title={t('vehicles.transport')} description={t('fleet.dimensionsHint')}>
      <div className="grid gap-4 sm:grid-cols-3">
        <AsyncSelect
          label={t('fleet.fields.licenseCategory')}
          value={form.watch('licenseCategory')}
          onChange={set('licenseCategory')}
          options={[
            { value: NONE, label: t('fleet.notSet') },
            ...LICENSE_CATEGORIES.map((category) => ({ value: category, label: category })),
          ]}
        />
        <CouplingSelect optional value={form.watch('couplingType')} onChange={set('couplingType')} />
        <TextField form={form} name="axleWeightKg" type="number" label={t('fleet.fields.axleWeightKg')} />
        <DimensionFields form={form} />
      </div>
    </SectionCard>
  )
}

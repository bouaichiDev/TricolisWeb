import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { HomeDepotFields } from '@/modules/resources/components/HomeDepotFields'
import { homeDepotValue, NO_HOME_DEPOT } from '@/modules/resources/utils/homeDepot'
import { useProviderOptions } from '@/modules/providers/hooks/useProviders'
import { ReferentialStatusSelect } from '@/modules/statuses/components/ReferentialStatusSelect'
import { useTypeItemOptions } from '@/modules/types/hooks/useTypes'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { TextField } from '@/shared/components/form/TextField'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import type { Trailer, TrailerPayload } from '../types/trailer'
import { CouplingSelect } from './CouplingSelect'
import { DimensionFields } from './DimensionFields'
import { asText, dimensionShape, toNullableNumber } from './dimensionSchema'

/** Sentinelle du choix « aucun » : Radix refuse une option de valeur vide. */
const NONE = 'none'

const capacity = z
  .string()
  .min(1, 'validation.required')
  .refine((value) => !Number.isNaN(Number(value)) && Number(value) >= 0, 'validation.positiveNumber')

/** Contraintes reprises de `StoreTrailerRequest`. */
const trailerSchema = z.object({
  providerId: z.string(),
  trailerTypeId: z.string().min(1, 'validation.required'),
  code: z.string().min(1, 'validation.required').max(64, 'validation.max'),
  registrationNumber: z.string().min(1, 'validation.required').max(32, 'validation.max'),
  couplingType: z.string().min(1, 'validation.required'),
  payloadCapacity: capacity,
  volumeCapacity: capacity,
  palletCapacity: capacity,
  status: z.string().min(1, 'validation.required'),
  startDepotId: z.string(),
  endDepotId: z.string(),
  ...dimensionShape,
})

type TrailerFormValues = z.infer<typeof trailerSchema>

interface TrailerFormProps {
  trailer?: Trailer
  isPending: boolean
  onSubmit: (payload: TrailerPayload) => Promise<unknown>
  onCancel: () => void
}

/**
 * Saisie d'une remorque.
 *
 * Le type vient du référentiel `trailer` de `type_items`. L'attelage est
 * obligatoire : c'est lui qui décide quels véhicules peuvent la tirer.
 */
export function TrailerForm({ trailer, isPending, onSubmit, onCancel }: TrailerFormProps) {
  const { t } = useTranslation()
  const providers = useProviderOptions()
  const types = useTypeItemOptions('trailer')

  const form = useForm<TrailerFormValues>({
    resolver: zodResolver(trailerSchema),
    defaultValues: {
      providerId: trailer?.providerId ?? NONE,
      trailerTypeId: trailer?.trailerTypeId ?? '',
      code: trailer?.code ?? '',
      registrationNumber: trailer?.registrationNumber ?? '',
      couplingType: trailer?.couplingType ?? '',
      payloadCapacity: asText(trailer?.payloadCapacity),
      volumeCapacity: asText(trailer?.volumeCapacity),
      palletCapacity: asText(trailer?.palletCapacity),
      status: trailer?.status ?? 'active',
      startDepotId: trailer?.startDepotId ?? NO_HOME_DEPOT,
      endDepotId: trailer?.endDepotId ?? NO_HOME_DEPOT,
      grossWeightKg: asText(trailer?.grossWeightKg),
      lengthM: asText(trailer?.lengthM),
      widthM: asText(trailer?.widthM),
      heightM: asText(trailer?.heightM),
      floorLengthM: asText(trailer?.floorLengthM),
    },
  })

  const { formError, handleError, clearError } = useApiFormError(form)
  const set = (name: keyof TrailerFormValues) => (value: string) =>
    form.setValue(name, value, { shouldDirty: true, shouldValidate: true })

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await onSubmit({
        ...values,
        providerId: values.providerId === NONE ? null : values.providerId,
        startDepotId: homeDepotValue(values.startDepotId),
        endDepotId: homeDepotValue(values.endDepotId),
        couplingType: values.couplingType as TrailerPayload['couplingType'],
        payloadCapacity: Number(values.payloadCapacity),
        volumeCapacity: Number(values.volumeCapacity),
        palletCapacity: Number(values.palletCapacity),
        grossWeightKg: toNullableNumber(values.grossWeightKg),
        lengthM: toNullableNumber(values.lengthM),
        widthM: toNullableNumber(values.widthM),
        heightM: toNullableNumber(values.heightM),
        floorLengthM: toNullableNumber(values.floorLengthM),
      })
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <FormErrorSummary message={formError} />

      <SectionCard title={t('trailers.identity')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <AsyncSelect
            label={t('trailers.fields.provider')}
            value={form.watch('providerId')}
            onChange={set('providerId')}
            options={[{ value: NONE, label: t('trailers.ownTrailer') }, ...providers.options]}
            isLoading={providers.isLoading}
          />
          <AsyncSelect
            label={t('trailers.fields.trailerType')}
            value={form.watch('trailerTypeId')}
            onChange={set('trailerTypeId')}
            options={types.options}
            isLoading={types.isLoading}
            required
            error={form.formState.errors.trailerTypeId?.message}
          />
          <TextField form={form} name="code" label={t('trailers.fields.code')} required />
          <TextField
            form={form}
            name="registrationNumber"
            label={t('trailers.fields.registrationNumber')}
            required
          />
          <CouplingSelect
            value={form.watch('couplingType')}
            onChange={set('couplingType')}
            error={form.formState.errors.couplingType?.message}
          />
          <ReferentialStatusSelect
            form={form}
            name="status"
            label={t('trailers.fields.status')}
            source="trailer"
          />
        </div>
      </SectionCard>

      <SectionCard title={t('resources.depots.title')} description={t('resources.depots.hint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <HomeDepotFields
            startDepotId={form.watch('startDepotId')}
            endDepotId={form.watch('endDepotId')}
            onChange={(name, value) => form.setValue(name, value, { shouldDirty: true })}
            errors={{
              startDepotId: form.formState.errors.startDepotId?.message,
              endDepotId: form.formState.errors.endDepotId?.message,
            }}
          />
        </div>
      </SectionCard>

      <SectionCard title={t('trailers.capacities')}>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField form={form} name="payloadCapacity" type="number" label={t('trailers.fields.payloadCapacity')} required />
          <TextField form={form} name="volumeCapacity" type="number" label={t('trailers.fields.volumeCapacity')} required />
          <TextField form={form} name="palletCapacity" type="number" label={t('trailers.fields.palletCapacity')} required />
        </div>
      </SectionCard>

      <SectionCard title={t('fleet.dimensions')} description={t('fleet.dimensionsHint')}>
        <div className="grid gap-4 sm:grid-cols-3">
          <DimensionFields form={form} />
        </div>
      </SectionCard>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={isPending || form.formState.isSubmitting}>
          {isPending ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </form>
  )
}

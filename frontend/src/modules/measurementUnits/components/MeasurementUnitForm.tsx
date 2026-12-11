import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { FormActions } from '@/shared/components/form/FormActions'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { SelectField } from '@/shared/components/form/SelectField'
import { StatusSelect } from '@/shared/components/form/StatusSelect'
import { TextField } from '@/shared/components/form/TextField'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import {
  UNIT_DIMENSIONS,
  type MeasurementUnit,
  type MeasurementUnitPayload,
} from '../types/measurementUnit'

/** Contraintes reprises de `StoreMeasurementUnitRequest`. */
const schema = z.object({
  code: z.string().min(1, 'validation.required').max(32, 'validation.max').regex(/^[a-z0-9_]+$/, 'measurementUnits.codeFormat'),
  name: z.string().min(1, 'validation.required').max(255, 'validation.max'),
  symbol: z.string().min(1, 'validation.required').max(16, 'validation.max'),
  dimension: z.enum(['weight', 'volume', 'length', 'count', 'time']),
  status: z.string().min(1, 'validation.required'),
})

type Values = z.infer<typeof schema>

interface MeasurementUnitFormProps {
  unit?: MeasurementUnit
  isPending: boolean
  onSubmit: (payload: MeasurementUnitPayload) => Promise<unknown>
  onCancel: () => void
}

/**
 * Saisie d'une unité de mesure.
 *
 * Le code et la dimension se fixent à la création ; une unité système est en
 * lecture seule, et le serveur la refuserait de toute façon.
 */
export function MeasurementUnitForm({ unit, isPending, onSubmit, onCancel }: MeasurementUnitFormProps) {
  const { t } = useTranslation()
  const readOnly = unit?.isSystem === true

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: unit?.code ?? '',
      name: unit?.name ?? '',
      symbol: unit?.symbol ?? '',
      dimension: unit?.dimension ?? 'weight',
      status: unit?.status ?? 'active',
    },
  })

  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await onSubmit(
        unit === undefined
          ? values
          : { name: values.name, symbol: values.symbol, status: values.status },
      )
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <FormErrorSummary message={formError} />

      <SectionCard
        title={t('measurementUnits.identity')}
        description={readOnly ? t('measurementUnits.systemHint') : undefined}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField form={form} name="code" label={t('measurementUnits.fields.code')} required disabled={unit !== undefined} />
          <TextField form={form} name="name" label={t('measurementUnits.fields.name')} required disabled={readOnly} />
          <TextField form={form} name="symbol" label={t('measurementUnits.fields.symbol')} required disabled={readOnly} />
          <SelectField
            form={form}
            name="dimension"
            label={t('measurementUnits.fields.dimension')}
            options={UNIT_DIMENSIONS.map((value) => ({ value, label: t(`measurementUnits.dimensions.${value}`) }))}
            disabled={unit !== undefined}
          />
          <StatusSelect form={form} name="status" label={t('measurementUnits.fields.status')} options={['active', 'inactive']} />
        </div>
      </SectionCard>

      {readOnly ? null : (
        <FormActions onCancel={onCancel} submitLabel={t('common.save')} isSubmitting={isPending || form.formState.isSubmitting} />
      )}
    </form>
  )
}

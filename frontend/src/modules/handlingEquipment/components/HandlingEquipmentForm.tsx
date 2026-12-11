import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { ReferentialStatusSelect } from '@/modules/statuses/components/ReferentialStatusSelect'
import { useTypeItemOptions } from '@/modules/types/hooks/useTypes'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { FormActions } from '@/shared/components/form/FormActions'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { TextField } from '@/shared/components/form/TextField'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import type { HandlingEquipment, HandlingEquipmentPayload } from '../types/handlingEquipment'
import { EquipmentDepotFields } from './EquipmentDepotFields'
import {
  handlingEquipmentSchema,
  NO_DEPOT,
  type HandlingEquipmentFormValues,
} from './handlingEquipmentSchema'

interface HandlingEquipmentFormProps {
  equipment?: HandlingEquipment
  isPending: boolean
  onSubmit: (payload: HandlingEquipmentPayload) => Promise<unknown>
  onCancel: () => void
}

/** Saisie d'un engin : identité, dépôt d'attache et place occupée une fois embarqué. */
export function HandlingEquipmentForm({ equipment, isPending, onSubmit, onCancel }: HandlingEquipmentFormProps) {
  const { t } = useTranslation()
  const types = useTypeItemOptions('handling_equipment')

  const form = useForm<HandlingEquipmentFormValues>({
    resolver: zodResolver(handlingEquipmentSchema),
    defaultValues: {
      code: equipment?.code ?? '',
      name: equipment?.name ?? '',
      handlingTypeId: equipment?.handlingTypeId ?? '',
      agencyId: '',
      depotId: equipment?.depotId ?? NO_DEPOT,
      serialNumber: equipment?.serialNumber ?? '',
      weightKg: equipment?.weightKg?.toString() ?? '0',
      occupiedVolumeM3: equipment?.occupiedVolumeM3?.toString() ?? '0',
      occupiedFloorM: equipment?.occupiedFloorM?.toString() ?? '0',
      status: equipment?.status ?? 'active',
    },
  })

  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await onSubmit({
        code: values.code,
        name: values.name,
        handlingTypeId: values.handlingTypeId,
        depotId: values.depotId === NO_DEPOT ? null : values.depotId,
        serialNumber: values.serialNumber === '' ? null : values.serialNumber,
        weightKg: Number(values.weightKg),
        occupiedVolumeM3: Number(values.occupiedVolumeM3 || 0),
        occupiedFloorM: Number(values.occupiedFloorM || 0),
        status: values.status,
      })
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <FormErrorSummary message={formError} />

      <SectionCard title={t('handlingEquipment.identity')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField form={form} name="code" label={t('handlingEquipment.fields.code')} required />
          <TextField form={form} name="name" label={t('handlingEquipment.fields.name')} required />
          <AsyncSelect
            label={t('handlingEquipment.fields.handlingType')}
            value={form.watch('handlingTypeId')}
            onChange={(value) => form.setValue('handlingTypeId', value, { shouldDirty: true, shouldValidate: true })}
            options={types.options}
            isLoading={types.isLoading}
            required
            error={form.formState.errors.handlingTypeId?.message}
          />
          <TextField form={form} name="serialNumber" label={t('handlingEquipment.fields.serialNumber')} />
          <EquipmentDepotFields form={form} />
          <ReferentialStatusSelect form={form} name="status" label={t('handlingEquipment.fields.status')} source="handling_equipment" />
        </div>
      </SectionCard>

      <SectionCard title={t('handlingEquipment.footprint')} description={t('handlingEquipment.footprintHint')}>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField form={form} name="weightKg" type="number" label={t('handlingEquipment.fields.weightKg')} required />
          <TextField form={form} name="occupiedVolumeM3" type="number" label={t('handlingEquipment.fields.occupiedVolumeM3')} />
          <TextField form={form} name="occupiedFloorM" type="number" label={t('handlingEquipment.fields.occupiedFloorM')} />
        </div>
      </SectionCard>

      <FormActions onCancel={onCancel} submitLabel={t('common.save')} isSubmitting={isPending || form.formState.isSubmitting} />
    </form>
  )
}

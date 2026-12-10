import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { useMeasurementUnitList } from '@/modules/measurementUnits/hooks/useMeasurementUnits'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { FormActions } from '@/shared/components/form/FormActions'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { SelectField } from '@/shared/components/form/SelectField'
import { StatusSelect } from '@/shared/components/form/StatusSelect'
import { TextField } from '@/shared/components/form/TextField'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import {
  QUALIFICATION_KINDS,
  QUALIFICATION_TARGETS,
  type Qualification,
  type QualificationPayload,
} from '../types/qualification'
import { NO_UNIT, qualificationSchema, type QualificationFormValues } from './qualificationSchema'

interface QualificationFormProps {
  qualification?: Qualification
  isPending: boolean
  onSubmit: (payload: QualificationPayload) => Promise<unknown>
  onCancel: () => void
}

/**
 * Saisie d'une aptitude.
 *
 * Une aptitude existante ne change que de nom et de statut : le code, la
 * nature, la cible, le niveau et l'unité sont ceux des attributions et des
 * exigences déjà posées — le serveur refuserait de les modifier.
 */
export function QualificationForm({ qualification, isPending, onSubmit, onCancel }: QualificationFormProps) {
  const { t } = useTranslation()
  const editing = qualification !== undefined
  const units = useMeasurementUnitList({ page: 1, perPage: 100, sort: 'name', direction: 'asc' })

  const form = useForm<QualificationFormValues>({
    resolver: zodResolver(qualificationSchema),
    defaultValues: {
      code: qualification?.code ?? '',
      name: qualification?.name ?? '',
      kind: qualification?.kind ?? 'skill',
      target: qualification?.target ?? 'person',
      maxLevel: qualification?.maxLevel?.toString() ?? '',
      valueUnitId: qualification?.valueUnitId ?? NO_UNIT,
      status: qualification?.status ?? 'active',
    },
  })

  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await onSubmit(
        editing
          ? { name: values.name, status: values.status }
          : {
              code: values.code,
              name: values.name,
              kind: values.kind,
              target: values.target,
              maxLevel: values.maxLevel === '' ? null : Number(values.maxLevel),
              valueUnitId: values.valueUnitId === NO_UNIT ? null : values.valueUnitId,
              status: values.status,
            },
      )
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <FormErrorSummary message={formError} />

      <SectionCard
        title={t('qualifications.identity')}
        description={qualification?.isSystem ? t('qualifications.systemHint') : undefined}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField form={form} name="code" label={t('qualifications.fields.code')} required disabled={editing} />
          <TextField form={form} name="name" label={t('qualifications.fields.name')} required />
          <SelectField
            form={form}
            name="kind"
            label={t('qualifications.fields.kind')}
            options={QUALIFICATION_KINDS.map((value) => ({ value, label: t(`qualifications.kinds.${value}`) }))}
            disabled={editing}
          />
          <SelectField
            form={form}
            name="target"
            label={t('qualifications.fields.target')}
            options={QUALIFICATION_TARGETS.map((value) => ({ value, label: t(`qualifications.targets.${value}`) }))}
            disabled={editing}
          />
          <TextField
            form={form}
            name="maxLevel"
            type="number"
            label={t('qualifications.fields.maxLevel')}
            description={t('qualifications.maxLevelHint')}
            disabled={editing}
          />
          <AsyncSelect
            label={t('qualifications.fields.valueUnit')}
            value={form.watch('valueUnitId')}
            onChange={(value) => form.setValue('valueUnitId', value, { shouldDirty: true })}
            options={[
              { value: NO_UNIT, label: t('qualifications.noUnit') },
              ...(units.data?.data ?? []).map((unit) => ({ value: unit.id, label: unit.name, hint: unit.symbol })),
            ]}
            isLoading={units.isPending}
            disabled={editing}
            description={t('qualifications.valueUnitHint')}
          />
          <StatusSelect form={form} name="status" label={t('qualifications.fields.status')} options={['active', 'inactive']} />
        </div>
      </SectionCard>

      <FormActions onCancel={onCancel} submitLabel={t('common.save')} isSubmitting={isPending || form.formState.isSubmitting} />
    </form>
  )
}

import { Controller, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { ControlledField } from '@/shared/components/form/ControlledField'

/** Le motif, obligatoire partout ; `TextField` ne sait pas écrire sur plusieurs lignes. */
export function ReasonField<T extends FieldValues>({ form, name }: { form: UseFormReturn<T>; name: Path<T> }) {
  const { t } = useTranslation()

  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <ControlledField
          label={t('driverTimes.form.reason')}
          value={field.value ?? ''}
          onChange={field.onChange}
          multiline
          required
          error={fieldState.error?.message}
        />
      )}
    />
  )
}

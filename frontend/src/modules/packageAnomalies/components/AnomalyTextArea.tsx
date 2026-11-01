import { Controller, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form'

import { ControlledField } from '@/shared/components/form/ControlledField'

/** Un texte obligatoire sur plusieurs lignes : motif ou note ; `TextField` n'écrit que sur une. */
export function AnomalyTextArea<T extends FieldValues>({ form, name, label }: { form: UseFormReturn<T>; name: Path<T>; label: string }) {
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <ControlledField label={label} value={field.value ?? ''} onChange={field.onChange} multiline required error={fieldState.error?.message} />
      )}
    />
  )
}

import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

interface ValidityFieldsProps {
  validFrom: string
  validTo: string
  onChange: (next: { validFrom?: string; validTo?: string }) => void
}

/** Les deux bornes de validité ; vides, la période est ouverte. */
export function ValidityFields({ validFrom, validTo, onChange }: ValidityFieldsProps) {
  const { t } = useTranslation()
  const id = useId()

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-from`}>{t('resources.fields.validFrom')}</Label>
        <Input id={`${id}-from`} type="date" value={validFrom} onChange={(e) => onChange({ validFrom: e.target.value })} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-to`}>{t('resources.fields.validTo')}</Label>
        <Input id={`${id}-to`} type="date" value={validTo} onChange={(e) => onChange({ validTo: e.target.value })} />
      </div>
    </>
  )
}

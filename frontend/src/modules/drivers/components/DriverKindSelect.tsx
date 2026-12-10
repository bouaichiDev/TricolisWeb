import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'

import type { DriverKind } from '../types/driver'

const DRIVER_KINDS: DriverKind[] = ['driver', 'helper']

interface DriverKindSelectProps {
  value: string
  onChange: (value: DriverKind) => void
}

/** Rôle de la personne : chauffeur ou aide-chauffeur. */
export function DriverKindSelect({ value, onChange }: DriverKindSelectProps) {
  const { t } = useTranslation()

  return (
    <AsyncSelect
      label={t('drivers.fields.kind')}
      value={value}
      onChange={(next) => onChange(next as DriverKind)}
      options={DRIVER_KINDS.map((kind) => ({ value: kind, label: t(`drivers.kinds.${kind}`) }))}
    />
  )
}

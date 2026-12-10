import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'

import { COUPLING_TYPES } from '../types/trailer'

/** Sentinelle du choix « non renseigné » : Radix refuse une option de valeur vide. */
export const NO_COUPLING = 'none'

interface CouplingSelectProps {
  value: string
  onChange: (value: string) => void
  /** Facultatif sur un véhicule, obligatoire sur une remorque. */
  optional?: boolean
  error?: string
}

export function CouplingSelect({ value, onChange, optional = false, error }: CouplingSelectProps) {
  const { t } = useTranslation()

  const options = COUPLING_TYPES.map((type) => ({ value: type, label: t(`fleet.coupling.${type}`) }))

  return (
    <AsyncSelect
      label={t('fleet.fields.couplingType')}
      value={value}
      onChange={onChange}
      options={optional ? [{ value: NO_COUPLING, label: t('fleet.notSet') }, ...options] : options}
      required={!optional}
      error={error}
    />
  )
}

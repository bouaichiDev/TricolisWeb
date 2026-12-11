import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { MeasurementUnit } from '@/modules/measurementUnits/types/measurementUnit'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import type { ResourceCapacity, ResourceCapacityPayload } from '../types/resource'
import { ValidityFields } from './ValidityFields'

interface ResourceCapacityFormProps {
  units: MeasurementUnit[]
  /** Capacité en cours de modification ; l'unité ne change plus alors. */
  editing: ResourceCapacity | null
  isPending: boolean
  error: string | null
  onSubmit: (payload: ResourceCapacityPayload) => void
  onCancel: () => void
}

/** Pose d'une capacité : une unité, une valeur, et une période facultative. */
export function ResourceCapacityForm({ units, editing, isPending, error, onSubmit, onCancel }: ResourceCapacityFormProps) {
  const { t } = useTranslation()
  const id = useId()

  const [unitId, setUnitId] = useState(editing?.unitId ?? '')
  const [value, setValue] = useState(editing?.value ?? '')
  const [validFrom, setValidFrom] = useState(editing?.validFrom ?? '')
  const [validTo, setValidTo] = useState(editing?.validTo ?? '')

  const symbol = units.find((unit) => unit.id === unitId)?.symbol

  const submit = () =>
    onSubmit({
      ...(editing === null ? { unitId } : {}),
      value: Number(value),
      validFrom: validFrom === '' ? null : validFrom,
      validTo: validTo === '' ? null : validTo,
    })

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <AsyncSelect
          label={t('resources.fields.unit')}
          value={unitId}
          onChange={setUnitId}
          disabled={editing !== null}
          options={units.map((unit) => ({ value: unit.id, label: unit.name, hint: unit.symbol }))}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-value`}>
            {symbol === undefined ? t('resources.fields.value') : t('resources.fields.valueWithUnit', { unit: symbol })}
          </Label>
          <Input id={`${id}-value`} type="number" min={0} step="any" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <ValidityFields
          validFrom={validFrom}
          validTo={validTo}
          onChange={(next) => {
            if (next.validFrom !== undefined) setValidFrom(next.validFrom)
            if (next.validTo !== undefined) setValidTo(next.validTo)
          }}
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {editing !== null ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
        <Button type="button" disabled={unitId === '' || value === '' || isPending} onClick={submit}>
          {editing === null ? t('resources.addCapacity') : t('common.save')}
        </Button>
      </div>
    </div>
  )
}

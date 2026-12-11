import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import { COST_TYPES, type ResourceCost, type ResourceCostPayload } from '../types/cost'
import { ValidityFields } from './ValidityFields'

interface ResourceCostFormProps {
  /** Coût en cours de modification ; son type ne change plus alors. */
  editing: ResourceCost | null
  isPending: boolean
  error: string | null
  onSubmit: (payload: ResourceCostPayload) => void
  onCancel: () => void
}

/** Pose d’un coût : un type, un montant, et une période facultative. La devise est celle de l’organisation. */
export function ResourceCostForm({ editing, isPending, error, onSubmit, onCancel }: ResourceCostFormProps) {
  const { t } = useTranslation()
  const id = useId()

  const [costType, setCostType] = useState(editing?.costType ?? '')
  const [amount, setAmount] = useState(editing?.amount ?? '')
  const [validFrom, setValidFrom] = useState(editing?.validFrom ?? '')
  const [validTo, setValidTo] = useState(editing?.validTo ?? '')

  const submit = () =>
    onSubmit({
      ...(editing === null ? { costType: costType as ResourceCostPayload['costType'] } : {}),
      // Une chaîne reste une chaîne : un flottant se relirait 0.45000000000000001.
      amount,
      validFrom: validFrom === '' ? null : validFrom,
      validTo: validTo === '' ? null : validTo,
    })

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <AsyncSelect
          label={t('resources.costs.fields.costType')}
          value={costType}
          onChange={setCostType}
          disabled={editing !== null}
          options={COST_TYPES.map((type) => ({ value: type, label: t(`resources.costs.types.${type}`) }))}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-amount`}>{t('resources.costs.fields.amount')}</Label>
          <Input id={`${id}-amount`} type="number" min={0} step="0.0001" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
        <Button type="button" disabled={costType === '' || amount === '' || isPending} onClick={submit}>
          {editing === null ? t('resources.costs.add') : t('common.save')}
        </Button>
      </div>
    </div>
  )
}

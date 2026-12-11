import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Qualification } from '@/modules/qualifications/types/qualification'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import type { ResourceGrant, ResourceGrantPayload } from '../types/resource'
import { ValidityFields } from './ValidityFields'

interface ResourceGrantFormProps {
  qualifications: Qualification[]
  /** Attribution en cours de modification ; l'aptitude ne change plus alors. */
  editing: ResourceGrant | null
  isPending: boolean
  error: string | null
  onSubmit: (payload: ResourceGrantPayload) => void
  onCancel: () => void
}

/**
 * Attribution d'une aptitude à une ressource.
 *
 * Le niveau n'est proposé que si l'aptitude en a (`maxLevel`), la valeur que si
 * elle a une unité — saisir ce qu'elle ne mesure pas serait refusé.
 */
export function ResourceGrantForm({ qualifications, editing, isPending, error, onSubmit, onCancel }: ResourceGrantFormProps) {
  const { t } = useTranslation()
  const id = useId()

  const [qualificationId, setQualificationId] = useState(editing?.qualificationId ?? '')
  const [level, setLevel] = useState(editing?.level?.toString() ?? '')
  const [value, setValue] = useState(editing?.value ?? '')
  const [validFrom, setValidFrom] = useState(editing?.validFrom ?? '')
  const [validTo, setValidTo] = useState(editing?.validTo ?? '')

  const selected = qualifications.find((qualification) => qualification.id === qualificationId)
  const maxLevel = selected?.maxLevel ?? null
  const showLevel = maxLevel !== null
  const symbol = selected?.valueUnit?.symbol

  const submit = () =>
    onSubmit({
      ...(editing === null ? { qualificationId } : {}),
      level: showLevel && level !== '' ? Number(level) : null,
      value: symbol !== undefined && value !== '' ? Number(value) : null,
      validFrom: validFrom === '' ? null : validFrom,
      validTo: validTo === '' ? null : validTo,
    })

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <AsyncSelect
          label={t('resources.fields.qualification')}
          value={qualificationId}
          onChange={setQualificationId}
          disabled={editing !== null}
          options={qualifications.map((qualification) => ({
            value: qualification.id,
            label: qualification.name,
            hint: qualification.code,
          }))}
        />

        {showLevel ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-level`}>{t('resources.fields.level', { max: maxLevel })}</Label>
            <Input id={`${id}-level`} type="number" min={0} max={maxLevel} value={level} onChange={(e) => setLevel(e.target.value)} />
          </div>
        ) : null}

        {symbol !== undefined ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-value`}>{t('resources.fields.valueWithUnit', { unit: symbol })}</Label>
            <Input id={`${id}-value`} type="number" min={0} step="any" value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
        ) : null}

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
        <Button type="button" disabled={qualificationId === '' || isPending} onClick={submit}>
          {editing === null ? t('resources.grant') : t('common.save')}
        </Button>
      </div>
    </div>
  )
}

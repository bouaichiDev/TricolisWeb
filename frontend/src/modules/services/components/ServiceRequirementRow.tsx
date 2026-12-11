import { Trash2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import type { Qualification } from '@/modules/qualifications/types/qualification'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

/** Une exigence en cours de saisie : les nombres restent du texte jusqu'à l'envoi. */
export interface RequirementDraft {
  qualificationId: string
  name: string
  minLevel: string
  minValue: string
}

interface ServiceRequirementRowProps {
  draft: RequirementDraft
  /** L'aptitude du référentiel, quand on la connaît : elle décide des champs proposés. */
  qualification: Qualification | undefined
  onChange: (next: RequirementDraft) => void
  onRemove: () => void
}

/**
 * Une exigence : l'aptitude, son niveau minimal et sa valeur minimale.
 *
 * Le niveau n'est proposé que si l'aptitude en a (`maxLevel`), la valeur que si
 * elle a une unité — le serveur refuserait le reste.
 */
export function ServiceRequirementRow({ draft, qualification, onChange, onRemove }: ServiceRequirementRowProps) {
  const { t } = useTranslation()
  const id = useId()

  const maxLevel = qualification?.maxLevel ?? null
  const symbol = qualification?.valueUnit?.symbol

  return (
    <li className="flex flex-wrap items-end gap-3 rounded-lg border p-2 text-sm">
      <span className="min-w-40 flex-1 font-medium">{draft.name}</span>

      {maxLevel !== null ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-level`}>{t('services.requirements.minLevel', { max: maxLevel })}</Label>
          <Input
            id={`${id}-level`}
            type="number"
            min={1}
            max={maxLevel}
            className="w-32"
            value={draft.minLevel}
            onChange={(event) => onChange({ ...draft, minLevel: event.target.value })}
          />
        </div>
      ) : null}

      {symbol !== undefined ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-value`}>{t('services.requirements.minValue', { unit: symbol })}</Label>
          <Input
            id={`${id}-value`}
            type="number"
            min={0}
            step="any"
            className="w-32"
            value={draft.minValue}
            onChange={(event) => onChange({ ...draft, minValue: event.target.value })}
          />
        </div>
      ) : null}

      <Button type="button" variant="ghost" size="icon" aria-label={t('services.requirements.remove')} onClick={onRemove}>
        <Trash2 className="size-4 text-destructive" aria-hidden />
      </Button>
    </li>
  )
}

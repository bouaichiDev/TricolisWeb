import { X } from 'lucide-react'
import type { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import type { Driver } from '@/modules/drivers/types/driver'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'

import { memberMessages, type MemberEntry, type TeamFormValues } from './teamSchema'

/** Sentinelle du choix « aucun » : Radix refuse une option de valeur vide. */
const NONE = 'none'
const PICK = 'pick'

interface TeamMemberFieldsProps {
  form: UseFormReturn<TeamFormValues>
  /** Toutes les personnes de l'organisation. */
  people: Driver[]
  /** Noms connus d'avance (membres déjà enregistrés), au cas où la liste ne les porterait pas. */
  knownNames?: Record<string, string>
  isLoading?: boolean
}

/**
 * Responsable et équipiers.
 *
 * Seul un chauffeur peut diriger ; les équipiers sont chauffeurs ou aides. Une
 * personne déjà choisie n'est plus proposée ailleurs, et il n'y a qu'un
 * responsable puisque le choix est unique. Le serveur reste l'autorité : ses
 * refus sur `members` sont montrés tels quels.
 */
export function TeamMemberFields({ form, people, knownNames = {}, isLoading }: TeamMemberFieldsProps) {
  const { t } = useTranslation()
  const members = form.watch('members')

  const lead = members.find((member) => member.role === 'lead')
  const others = members.filter((member) => member.role !== 'lead')
  const chosen = new Set(members.map((member) => member.driverId))

  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? knownNames[id] ?? id
  const set = (next: MemberEntry[]) => form.setValue('members', next, { shouldDirty: true })
  const label = (person: Driver) => `${person.name} · ${t(`drivers.kinds.${person.kind}`)}`

  const leadOptions = people
    .filter((person) => person.kind === 'driver' && (person.id === lead?.driverId || !chosen.has(person.id)))
    .map((person) => ({ value: person.id, label: label(person) }))

  const addable = people
    .filter((person) => !chosen.has(person.id))
    .map((person) => ({ value: person.id, label: label(person) }))

  const messages = memberMessages(form.formState.errors.members)

  return (
    <div className="flex flex-col gap-4">
      <AsyncSelect
        label={t('teams.fields.lead')}
        value={lead?.driverId ?? NONE}
        onChange={(value) =>
          set([...(value === NONE ? [] : [{ driverId: value, role: 'lead' as const }]), ...others])
        }
        options={[{ value: NONE, label: t('teams.noLead') }, ...leadOptions]}
        isLoading={isLoading}
        description={t('teams.leadHint')}
      />

      <ul className="flex flex-col gap-2">
        {others.length === 0 ? (
          <li className="text-sm text-muted-foreground">{t('teams.noMember')}</li>
        ) : null}
        {others.map((member) => (
          <li key={member.driverId} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
            <span>{nameOf(member.driverId)}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => set(members.filter((entry) => entry.driverId !== member.driverId))}
            >
              <X className="size-4" aria-hidden />
              {t('teams.removeMember')}
            </Button>
          </li>
        ))}
      </ul>

      <AsyncSelect
        label={t('teams.fields.addMember')}
        value={PICK}
        onChange={(value) => set([...members, { driverId: value, role: 'member' }])}
        options={[{ value: PICK, label: t('teams.pickMember'), disabled: true }, ...addable]}
        isLoading={isLoading}
      />

      {messages.map((message) => (
        <p key={message} role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ))}
    </div>
  )
}

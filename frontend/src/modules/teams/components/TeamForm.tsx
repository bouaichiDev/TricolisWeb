import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { useDriverList } from '@/modules/drivers/hooks/useDrivers'
import { ReferentialStatusSelect } from '@/modules/statuses/components/ReferentialStatusSelect'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { TextField } from '@/shared/components/form/TextField'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import type { Team, TeamPayload } from '../types/team'
import { TeamMemberFields } from './TeamMemberFields'
import { fromMembers, teamSchema, type TeamFormValues } from './teamSchema'

interface TeamFormProps {
  team?: Team
  isPending: boolean
  onSubmit: (payload: TeamPayload) => Promise<unknown>
  onCancel: () => void
}

/** Saisie d'une équipe : identité, responsable et équipiers. */
export function TeamForm({ team, isPending, onSubmit, onCancel }: TeamFormProps) {
  const { t } = useTranslation()
  const people = useDriverList({ page: 1, perPage: 100, sort: 'name', direction: 'asc' })

  const form = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: {
      code: team?.code ?? '',
      name: team?.name ?? '',
      status: team?.status ?? 'active',
      members: fromMembers(team?.members),
    },
  })

  const { formError, handleError, clearError } = useApiFormError(form)

  const knownNames = Object.fromEntries((team?.members ?? []).map((m) => [m.driverId, m.name ?? m.driverId]))

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await onSubmit(values)
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <FormErrorSummary message={formError} />

      <SectionCard title={t('teams.identity')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField form={form} name="code" label={t('teams.fields.code')} required />
          <TextField form={form} name="name" label={t('teams.fields.name')} required />
          <ReferentialStatusSelect form={form} name="status" label={t('teams.fields.status')} source="team" />
        </div>
      </SectionCard>

      <SectionCard title={t('teams.members')} description={t('teams.membersHint')}>
        <TeamMemberFields
          form={form}
          people={people.data?.data ?? []}
          knownNames={knownNames}
          isLoading={people.isLoading}
        />
      </SectionCard>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={isPending || form.formState.isSubmitting}>
          {isPending ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </form>
  )
}

import { UserMinus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useDriverList } from '@/modules/drivers/hooks/useDrivers'
import { useTeamList } from '@/modules/teams/hooks/useTeams'
import { ApiError } from '@/shared/api/client'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { useAddCrewMember, useAssignTeam, useRemoveCrewMember } from '../hooks/useTourCrew'
import type { Tour } from '../types/tour'

/** Une tournée terminée ou annulée ne bouge plus : le serveur refuserait tout changement. */
const CLOSED = ['completed', 'cancelled']

/** Le message à montrer : celui du serveur sur le champ fautif, tel quel, sinon le message général. */
const messageOf = (error: unknown, field: string, fallback: string) =>
  error instanceof ApiError ? (error.errors[field]?.[0] ?? error.message) : fallback

const PAGE = { page: 1, perPage: 100, sort: 'name', direction: 'asc' } as const

/**
 * Équipage d'une tournée : le chauffeur principal, puis les équipiers.
 *
 * Les équipiers viennent un à un ou avec une équipe (marqués « via équipe »).
 * Les actions exigent `tours.update` et une tournée encore ouverte ; un refus
 * (422 sur `driverId` ou `teamId`) est affiché mot pour mot, car le serveur
 * connaît les règles — disponibilité le même jour, responsable chauffeur.
 */
export function TourCrewPanel({ tour }: { tour: Tour }) {
  const { t } = useTranslation()
  const canEdit = usePermission('tours.update') && !CLOSED.includes(tour.status)
  const canListPeople = usePermission('drivers.view')
  const canListTeams = usePermission('teams.view')

  const [person, setPerson] = useState('')
  const [team, setTeam] = useState('')
  const [error, setError] = useState<string | null>(null)

  const people = useDriverList(PAGE, canEdit && canListPeople)
  const teams = useTeamList({ page: 1, perPage: 100, sort: 'name', direction: 'asc' }, canEdit && canListTeams)
  const add = useAddCrewMember(tour.id)
  const remove = useRemoveCrewMember(tour.id)
  const assign = useAssignTeam(tour.id)

  const crew = tour.crew ?? []
  const taken = new Set([...crew.map((member) => member.driverId), tour.driverId])

  const personOptions = (people.data?.data ?? [])
    .filter((candidate) => !taken.has(candidate.id))
    .map((candidate) => ({ value: candidate.id, label: `${candidate.name} · ${t(`drivers.kinds.${candidate.kind}`)}` }))
  const teamOptions = (teams.data?.data ?? []).map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))

  const run = (field: string, mutate: () => Promise<unknown>) => {
    setError(null)
    mutate().catch((failure: unknown) => setError(messageOf(failure, field, t('errors.unexpected'))))
  }

  return (
    <SectionCard title={t('tours.crew.title')} description={t('tours.crew.hint')}>
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          <span className="text-muted-foreground">{t('tours.crew.mainDriver')} : </span>
          {tour.driverName ?? <span className="text-muted-foreground">{t('tours.crew.noDriver')}</span>}
        </p>

        <ul className="flex flex-col gap-2">
          {crew.length === 0 ? (
            <li className="text-sm text-muted-foreground">{t('tours.crew.empty')}</li>
          ) : null}
          {crew.map((member) => (
            <li key={member.driverId} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span>{member.name ?? member.driverId}</span>
                <span className="text-muted-foreground">{t(`drivers.kinds.${member.role}`)}</span>
                {member.teamId === null ? null : <Badge variant="secondary">{t('tours.crew.viaTeam')}</Badge>}
              </span>
              {canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={() => run('driverId', () => remove.mutateAsync(member.driverId))}
                >
                  <UserMinus className="size-4" aria-hidden />
                  {t('tours.crew.remove')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>

        {canEdit && canListPeople ? (
          <div className="flex items-end gap-2">
            <div className="min-w-64">
              <AsyncSelect
                label={t('tours.crew.person')}
                value={person}
                onChange={setPerson}
                options={personOptions}
                isLoading={people.isLoading}
              />
            </div>
            <Button
              type="button"
              disabled={person === '' || add.isPending}
              onClick={() =>
                run('driverId', async () => {
                  await add.mutateAsync(person)
                  setPerson('')
                })
              }
            >
              {t('tours.crew.add')}
            </Button>
          </div>
        ) : null}

        {canEdit && canListTeams ? (
          <div className="flex items-end gap-2">
            <div className="min-w-64">
              <AsyncSelect
                label={t('tours.crew.team')}
                value={team}
                onChange={setTeam}
                options={teamOptions}
                isLoading={teams.isLoading}
              />
            </div>
            <Button
              type="button"
              disabled={team === '' || assign.isPending}
              onClick={() =>
                run('teamId', async () => {
                  await assign.mutateAsync(team)
                  setTeam('')
                })
              }
            >
              {t('tours.crew.assignTeam')}
            </Button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </SectionCard>
  )
}

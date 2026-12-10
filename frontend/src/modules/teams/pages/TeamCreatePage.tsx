import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { PageHeader } from '@/shared/components/layout/PageHeader'

import { TeamForm } from '../components/TeamForm'
import { useCreateTeam } from '../hooks/useTeams'

export function TeamCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateTeam()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('teams.createTitle')} description={t('teams.subtitle')} />

      <TeamForm
        isPending={create.isPending}
        onCancel={() => void navigate('/teams')}
        onSubmit={async (payload) => {
          await create.mutateAsync(payload)
          void navigate('/teams')
        }}
      />
    </div>
  )
}

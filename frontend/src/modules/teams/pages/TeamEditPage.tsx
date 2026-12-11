import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { TeamForm } from '../components/TeamForm'
import { useTeam, useUpdateTeam } from '../hooks/useTeams'

export function TeamEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id = '' } = useParams()

  const team = useTeam(id)
  const update = useUpdateTeam()

  if (team.error) {
    return <ErrorState error={team.error} onRetry={() => void team.refetch()} />
  }

  if (team.data === undefined) {
    return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('teams.editTitle')} description={team.data.code} />

      <TeamForm
        team={team.data}
        isPending={update.isPending}
        onCancel={() => void navigate('/teams')}
        onSubmit={async (payload) => {
          await update.mutateAsync({ id, ...payload })
          void navigate('/teams')
        }}
      />
    </div>
  )
}

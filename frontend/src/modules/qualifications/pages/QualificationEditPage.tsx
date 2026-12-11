import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { QualificationForm } from '../components/QualificationForm'
import { useQualification, useUpdateQualification } from '../hooks/useQualifications'

export function QualificationEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id = '' } = useParams()

  const qualification = useQualification(id)
  const update = useUpdateQualification()

  if (qualification.error) return <ErrorState error={qualification.error} onRetry={() => void qualification.refetch()} />
  if (qualification.data === undefined) return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('qualifications.editTitle')} description={qualification.data.code} />

      <QualificationForm
        qualification={qualification.data}
        isPending={update.isPending}
        onCancel={() => void navigate('/qualifications')}
        onSubmit={async (payload) => {
          await update.mutateAsync({ id, ...payload })
          void navigate('/qualifications')
        }}
      />
    </div>
  )
}

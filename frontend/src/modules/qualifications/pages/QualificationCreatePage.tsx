import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { PageHeader } from '@/shared/components/layout/PageHeader'

import { QualificationForm } from '../components/QualificationForm'
import { useCreateQualification } from '../hooks/useQualifications'

export function QualificationCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateQualification()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('qualifications.createTitle')} description={t('qualifications.subtitle')} />

      <QualificationForm
        isPending={create.isPending}
        onCancel={() => void navigate('/qualifications')}
        onSubmit={async (payload) => {
          await create.mutateAsync(payload)
          void navigate('/qualifications')
        }}
      />
    </div>
  )
}

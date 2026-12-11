import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { PageHeader } from '@/shared/components/layout/PageHeader'

import { TrailerForm } from '../components/TrailerForm'
import { useCreateTrailer } from '../hooks/useTrailers'

export function TrailerCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateTrailer()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('trailers.createTitle')} description={t('trailers.subtitle')} />

      <TrailerForm
        isPending={create.isPending}
        onCancel={() => void navigate('/trailers')}
        onSubmit={async (payload) => {
          const trailer = await create.mutateAsync(payload)
          void navigate(`/trailers/${trailer.id}`)
        }}
      />
    </div>
  )
}

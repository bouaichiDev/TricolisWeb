import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { TrailerForm } from '../components/TrailerForm'
import { useTrailer, useUpdateTrailer } from '../hooks/useTrailers'

export function TrailerEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id = '' } = useParams()

  const trailer = useTrailer(id)
  const update = useUpdateTrailer()

  if (trailer.error) {
    return <ErrorState error={trailer.error} onRetry={() => void trailer.refetch()} />
  }

  if (trailer.data === undefined) {
    return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('trailers.editTitle')} description={trailer.data.code} />

      <TrailerForm
        trailer={trailer.data}
        isPending={update.isPending}
        onCancel={() => void navigate(`/trailers/${id}`)}
        onSubmit={async (payload) => {
          await update.mutateAsync({ id, ...payload })
          void navigate(`/trailers/${id}`)
        }}
      />
    </div>
  )
}

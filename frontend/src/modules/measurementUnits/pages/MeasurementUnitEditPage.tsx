import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { MeasurementUnitForm } from '../components/MeasurementUnitForm'
import { useMeasurementUnit, useUpdateMeasurementUnit } from '../hooks/useMeasurementUnits'

export function MeasurementUnitEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id = '' } = useParams()

  const unit = useMeasurementUnit(id)
  const update = useUpdateMeasurementUnit()

  if (unit.error) return <ErrorState error={unit.error} onRetry={() => void unit.refetch()} />
  if (unit.data === undefined) return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('measurementUnits.editTitle')} description={unit.data.code} />

      <MeasurementUnitForm
        unit={unit.data}
        isPending={update.isPending}
        onCancel={() => void navigate('/measurement-units')}
        onSubmit={async (payload) => {
          await update.mutateAsync({ id, ...payload })
          void navigate('/measurement-units')
        }}
      />
    </div>
  )
}

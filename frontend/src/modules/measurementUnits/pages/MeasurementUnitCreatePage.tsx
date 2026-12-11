import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { PageHeader } from '@/shared/components/layout/PageHeader'

import { MeasurementUnitForm } from '../components/MeasurementUnitForm'
import { useCreateMeasurementUnit } from '../hooks/useMeasurementUnits'

export function MeasurementUnitCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateMeasurementUnit()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('measurementUnits.createTitle')} description={t('measurementUnits.subtitle')} />

      <MeasurementUnitForm
        isPending={create.isPending}
        onCancel={() => void navigate('/measurement-units')}
        onSubmit={async (payload) => {
          await create.mutateAsync(payload)
          void navigate('/measurement-units')
        }}
      />
    </div>
  )
}

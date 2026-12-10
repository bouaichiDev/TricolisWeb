import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { HandlingEquipmentForm } from '../components/HandlingEquipmentForm'
import { useHandlingEquipment, useUpdateHandlingEquipment } from '../hooks/useHandlingEquipment'

export function HandlingEquipmentEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id = '' } = useParams()

  const equipment = useHandlingEquipment(id)
  const update = useUpdateHandlingEquipment()

  if (equipment.error) return <ErrorState error={equipment.error} onRetry={() => void equipment.refetch()} />
  if (equipment.data === undefined) return <p className="text-sm text-muted-foreground">{t('common.loading')}</p>

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('handlingEquipment.editTitle')} description={equipment.data.code} />

      <HandlingEquipmentForm
        equipment={equipment.data}
        isPending={update.isPending}
        onCancel={() => void navigate(`/handling-equipment/${id}`)}
        onSubmit={async (payload) => {
          await update.mutateAsync({ id, ...payload })
          void navigate(`/handling-equipment/${id}`)
        }}
      />
    </div>
  )
}

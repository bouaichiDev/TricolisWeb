import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { PageHeader } from '@/shared/components/layout/PageHeader'

import { HandlingEquipmentForm } from '../components/HandlingEquipmentForm'
import { useCreateHandlingEquipment } from '../hooks/useHandlingEquipment'

export function HandlingEquipmentCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateHandlingEquipment()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('handlingEquipment.createTitle')} description={t('handlingEquipment.subtitle')} />

      <HandlingEquipmentForm
        isPending={create.isPending}
        onCancel={() => void navigate('/handling-equipment')}
        onSubmit={async (payload) => {
          const equipment = await create.mutateAsync(payload)
          void navigate(`/handling-equipment/${equipment.id}`)
        }}
      />
    </div>
  )
}

import { Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { ResourceCostsTab } from '@/modules/resources/components/ResourceCostsTab'
import { ResourceAvailabilityTab } from '@/modules/resources/components/ResourceAvailabilityTab'
import { ResourceCapacitiesTab } from '@/modules/resources/components/ResourceCapacitiesTab'
import { ResourceQualificationsTab } from '@/modules/resources/components/ResourceQualificationsTab'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { DetailSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { DetailField } from '@/shared/components/layout/DetailField'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'

import { useHandlingEquipment } from '../hooks/useHandlingEquipment'

/** Fiche d'un engin de manutention : identité, place occupée, aptitudes et capacités. */
export function HandlingEquipmentDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()

  const { data: equipment, isPending, error, refetch } = useHandlingEquipment(id)

  if (isPending) return <DetailSkeleton />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!equipment) return null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={equipment.name}
        description={equipment.code}
        actions={
          <PermissionGuard permission="handling_equipment.update">
            <Button asChild variant="outline">
              <Link to={`/handling-equipment/${equipment.id}/edit`}>
                <Pencil className="size-4" aria-hidden />
                {t('common.edit')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <SectionCard title={t('handlingEquipment.identity')}>
        <dl className="grid gap-x-8 sm:grid-cols-2">
          <DetailField label={t('handlingEquipment.fields.handlingType')}>{equipment.handlingType?.name}</DetailField>
          <DetailField label={t('handlingEquipment.fields.serialNumber')}>{equipment.serialNumber}</DetailField>
          <DetailField label={t('handlingEquipment.fields.status')}>
            <StatusBadge status={equipment.status} source="handling_equipment" />
          </DetailField>
        </dl>
      </SectionCard>

      <SectionCard title={t('handlingEquipment.footprint')} description={t('handlingEquipment.footprintHint')}>
        <dl className="grid gap-x-8 sm:grid-cols-3">
          <DetailField label={t('handlingEquipment.fields.weightKg')}>{`${equipment.weightKg} kg`}</DetailField>
          <DetailField label={t('handlingEquipment.fields.occupiedVolumeM3')}>{`${Number(equipment.occupiedVolumeM3)} m³`}</DetailField>
          <DetailField label={t('handlingEquipment.fields.occupiedFloorM')}>{`${Number(equipment.occupiedFloorM)} m`}</DetailField>
        </dl>
      </SectionCard>

      <ResourceQualificationsTab resourceType="handling_equipment" resourceId={equipment.id} />
      <ResourceCapacitiesTab resourceType="handling_equipment" resourceId={equipment.id} />
      <ResourceAvailabilityTab resourceType="handling_equipment" resourceId={equipment.id} />
      <ResourceCostsTab resourceType="handling_equipment" resourceId={equipment.id} />
    </div>
  )
}

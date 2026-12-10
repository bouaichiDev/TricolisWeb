import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useMeasurementUnitList } from '@/modules/measurementUnits/hooks/useMeasurementUnits'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { useRemoveCapacity, useResourceCapacities, useSaveCapacity } from '../hooks/useResourceGrants'
import type { ResourceCapacity, ResourceType } from '../types/resource'
import { apiMessage } from '../utils/apiMessage'
import { ResourceCapacityForm } from './ResourceCapacityForm'
import { ValidityText } from './ValidityText'

/**
 * Unités qu'un véhicule ou une remorque tire de sa fiche, pas d'une capacité :
 * le serveur les refuserait, on ne les propose donc pas.
 */
const FROM_RECORD = ['kg', 'm3', 'pallet', 'floor_m']

interface ResourceCapacitiesTabProps {
  resourceType: ResourceType
  resourceId: string
}

/**
 * Capacités d'une ressource, par unité et par période.
 *
 * Écrire exige `resources.capacities.manage` ; un refus du serveur
 * (chevauchement de périodes, par exemple) est affiché mot pour mot.
 */
export function ResourceCapacitiesTab({ resourceType, resourceId }: ResourceCapacitiesTabProps) {
  const { t } = useTranslation()
  const canManage = usePermission('resources.capacities.manage')

  const [editing, setEditing] = useState<ResourceCapacity | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Change après chaque enregistrement : le formulaire repart vide.
  const [saved, setSaved] = useState(0)

  const capacities = useResourceCapacities(resourceType, resourceId)
  const units = useMeasurementUnitList({ page: 1, perPage: 100, sort: 'name', direction: 'asc' }, canManage)
  const save = useSaveCapacity(resourceType, resourceId)
  const remove = useRemoveCapacity(resourceType, resourceId)

  const fixedByRecord = resourceType === 'vehicle' || resourceType === 'trailer'
  const offered = (units.data?.data ?? []).filter((unit) => !(fixedByRecord && FROM_RECORD.includes(unit.code)))
  const rows = capacities.data ?? []

  return (
    <SectionCard title={t('resources.capacities.title')} description={t('resources.capacities.hint')}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          {rows.length === 0 && !capacities.isPending ? (
            <li className="text-sm text-muted-foreground">{t('resources.capacities.empty')}</li>
          ) : null}

          {rows.map((capacity) => (
            <li key={capacity.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <div className="flex flex-col">
                <span className="font-medium">
                  {capacity.unit?.name ?? capacity.unitId} : {capacity.value} {capacity.unit?.symbol ?? ''}
                </span>
                <span className="text-muted-foreground">
                  <ValidityText validFrom={capacity.validFrom} validTo={capacity.validTo} />
                </span>
              </div>
              {canManage ? (
                <span className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(capacity)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('common.delete')}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(capacity.id, { onError: (failure) => setError(apiMessage(failure, t('errors.unexpected'))) })}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>

        {canManage ? (
          <ResourceCapacityForm
            key={`${editing?.id ?? 'new'}-${saved}`}
            units={offered}
            editing={editing}
            isPending={save.isPending}
            error={error}
            onCancel={() => {
              setEditing(null)
              setError(null)
            }}
            onSubmit={(payload) => {
              setError(null)
              save.mutate(
                { ...payload, capacityId: editing?.id },
                {
                  onSuccess: () => {
                    setEditing(null)
                    setSaved((count) => count + 1)
                  },
                  onError: (failure) => setError(apiMessage(failure, t('errors.unexpected'))),
                },
              )
            }}
          />
        ) : null}
      </div>
    </SectionCard>
  )
}

import { Unplug } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useHandlingEquipmentList } from '@/modules/handlingEquipment/hooks/useHandlingEquipment'
import { ApiError } from '@/shared/api/client'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { useLoadEquipment, useUnloadEquipment } from '../hooks/useTourHandlingEquipment'
import type { Tour } from '../types/tour'

/** Le message à montrer : celui du serveur sur `handlingEquipmentId`, tel quel, sinon le message général. */
const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? (error.errors.handlingEquipmentId?.[0] ?? error.message) : fallback

/**
 * Engins de manutention embarqués sur la tournée.
 *
 * Chaque engin retire sa place de la capacité nette. Embarquer et débarquer ne
 * sont proposés qu'à qui peut modifier la tournée ; un refus (engin déjà pris
 * le même jour, par exemple) est affiché mot pour mot.
 */
export function TourEquipmentList({ tour, canEdit }: { tour: Tour; canEdit: boolean }) {
  const { t } = useTranslation()
  const canListEquipment = usePermission('handling_equipment.view')
  const [selected, setSelected] = useState('')
  const [error, setError] = useState<string | null>(null)

  const catalogue = useHandlingEquipmentList({ page: 1, perPage: 100, status: 'active' }, canEdit && canListEquipment)
  const load = useLoadEquipment(tour.id)
  const unload = useUnloadEquipment(tour.id)

  const loaded = tour.handlingEquipment ?? []
  const loadedIds = loaded.map((equipment) => equipment.id)
  const available = (catalogue.data?.data ?? [])
    .filter((equipment) => !loadedIds.includes(equipment.id))
    .map((equipment) => ({ value: equipment.id, label: `${equipment.code} · ${equipment.name}` }))

  const run = (mutate: () => Promise<unknown>) => {
    setError(null)
    mutate().catch((failure: unknown) => setError(messageOf(failure, t('errors.unexpected'))))
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t('tours.equipment.title')}</h3>

      <ul className="flex flex-col gap-2">
        {loaded.length === 0 ? (
          <li className="text-sm text-muted-foreground">{t('tours.equipment.empty')}</li>
        ) : null}
        {loaded.map((equipment) => (
          <li key={equipment.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
            <span>
              {equipment.code} · {equipment.name}
              <span className="text-muted-foreground">
                {' '}
                ({t('tours.equipment.footprint', {
                  weight: equipment.weightKg,
                  volume: Number(equipment.occupiedVolumeM3),
                  floor: Number(equipment.occupiedFloorM),
                })})
              </span>
            </span>
            {canEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={unload.isPending}
                onClick={() => run(() => unload.mutateAsync(equipment.id))}
              >
                <Unplug className="size-4" aria-hidden />
                {t('tours.equipment.unload')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {canEdit ? (
        <div className="flex items-end gap-2">
          <div className="min-w-64">
            <AsyncSelect
              label={t('tours.equipment.select')}
              value={selected}
              onChange={setSelected}
              options={available}
              isLoading={catalogue.isLoading}
            />
          </div>
          <Button
            type="button"
            disabled={selected === '' || load.isPending}
            onClick={() =>
              run(async () => {
                await load.mutateAsync(selected)
                setSelected('')
              })
            }
          >
            {t('tours.equipment.load')}
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

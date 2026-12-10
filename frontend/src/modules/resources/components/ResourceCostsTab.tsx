import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'
import { formatMoney } from '@/shared/utils/format'

import { useRemoveCost, useResourceCosts, useSaveCost } from '../hooks/useResourceCosts'
import type { ResourceCost } from '../types/cost'
import type { ResourceType } from '../types/resource'
import { apiMessage } from '../utils/apiMessage'
import { ResourceCostForm } from './ResourceCostForm'
import { ValidityText } from './ValidityText'

interface ResourceCostsTabProps {
  resourceType: ResourceType
  resourceId: string
}

/**
 * Coûts datés d’une ressource : par jour, tournée, km, heure ou arrêt.
 *
 * Lire exige `resources.costs.view`, écrire `resources.costs.manage` ; sans la
 * lecture rien n’est monté ni demandé — le serveur répondrait 403. Un refus du
 * serveur (chevauchement, autre devise…) est affiché mot pour mot.
 */
export function ResourceCostsTab({ resourceType, resourceId }: ResourceCostsTabProps) {
  const { t } = useTranslation()
  const canView = usePermission('resources.costs.view')
  const canManage = usePermission('resources.costs.manage')

  const [editing, setEditing] = useState<ResourceCost | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Change après chaque enregistrement : le formulaire repart vide.
  const [saved, setSaved] = useState(0)

  const costs = useResourceCosts(resourceType, resourceId, canView)
  const save = useSaveCost(resourceType, resourceId)
  const remove = useRemoveCost(resourceType, resourceId)

  if (!canView) return null

  const rows = costs.data ?? []
  const fail = (failure: unknown) => setError(apiMessage(failure, t('errors.unexpected')))

  return (
    <SectionCard title={t('resources.costs.title')} description={t('resources.costs.hint')}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          {rows.length === 0 && !costs.isPending ? (
            <li className="text-sm text-muted-foreground">{t('resources.costs.empty')}</li>
          ) : null}

          {rows.map((cost) => (
            <li key={cost.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <div className="flex flex-col">
                <span className="font-medium">
                  {t(`resources.costs.types.${cost.costType}`)} : {formatMoney(cost.amount, cost.currencyCode)}
                </span>
                <span className="text-muted-foreground">
                  <ValidityText validFrom={cost.validFrom} validTo={cost.validTo} />
                </span>
              </div>
              {canManage ? (
                <span className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(cost)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('common.delete')}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(cost.id, { onError: fail })}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>

        {canManage ? (
          <ResourceCostForm
            key={`${editing?.id ?? 'new'}-${saved}`}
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
                { ...payload, costId: editing?.id },
                {
                  onSuccess: () => {
                    setEditing(null)
                    setSaved((count) => count + 1)
                  },
                  onError: fail,
                },
              )
            }}
          />
        ) : null}
      </div>
    </SectionCard>
  )
}

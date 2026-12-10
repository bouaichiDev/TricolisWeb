import type { TFunction } from 'i18next'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useQualificationList } from '@/modules/qualifications/hooks/useQualifications'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { useRemoveGrant, useResourceGrants, useSaveGrant } from '../hooks/useResourceGrants'
import type { ResourceGrant, ResourceType } from '../types/resource'
import { apiMessage } from '../utils/apiMessage'
import { ResourceGrantForm } from './ResourceGrantForm'
import { ValidityText } from './ValidityText'

interface ResourceQualificationsTabProps {
  resourceType: ResourceType
  resourceId: string
}

/** Niveau et valeur d'une attribution, quand l'aptitude en porte. */
const details = (grant: ResourceGrant, t: TFunction): string[] => [
  ...(grant.level !== null ? [t('resources.levelValue', { level: grant.level })] : []),
  ...(grant.value !== null ? [`${grant.value} ${grant.unit ?? ''}`.trim()] : []),
]

/** Un chauffeur porte des aptitudes de personne ; véhicule, remorque et engin, de transport. */
const targetOf = (type: ResourceType) => (type === 'driver' ? 'person' : 'transport')

/**
 * Aptitudes d'une ressource : permis, habilitations, équipements.
 *
 * Les mêmes lignes servent les quatre fiches ; seule la cible des aptitudes
 * proposées change. L'attribution exige `resources.qualifications.grant`, et un
 * refus du serveur est affiché mot pour mot.
 */
export function ResourceQualificationsTab({ resourceType, resourceId }: ResourceQualificationsTabProps) {
  const { t } = useTranslation()
  const canGrant = usePermission('resources.qualifications.grant')

  const [editing, setEditing] = useState<ResourceGrant | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Change après chaque enregistrement : le formulaire repart vide.
  const [saved, setSaved] = useState(0)

  const grants = useResourceGrants(resourceType, resourceId)
  const qualifications = useQualificationList(
    { page: 1, perPage: 100, sort: 'name', direction: 'asc', target: targetOf(resourceType) },
    canGrant,
  )
  const save = useSaveGrant(resourceType, resourceId)
  const remove = useRemoveGrant(resourceType, resourceId)

  const rows = grants.data ?? []

  return (
    <SectionCard title={t('resources.qualifications.title')} description={t('resources.qualifications.hint')}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          {rows.length === 0 && !grants.isPending ? (
            <li className="text-sm text-muted-foreground">{t('resources.qualifications.empty')}</li>
          ) : null}

          {rows.map((grant) => (
            <li key={grant.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <div className="flex flex-col">
                <span className="font-medium">{grant.name}</span>
                <span className="text-muted-foreground">
                  {details(grant, t).map((part) => `${part} · `)}
                  <ValidityText validFrom={grant.validFrom} validTo={grant.validTo} />
                </span>
              </div>
              {canGrant ? (
                <span className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(grant)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('common.delete')}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(grant.id, { onError: (failure) => setError(apiMessage(failure, t('errors.unexpected'))) })}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>

        {canGrant ? (
          <ResourceGrantForm
            key={`${editing?.id ?? 'new'}-${saved}`}
            qualifications={qualifications.data?.data ?? []}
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
                { ...payload, grantId: editing?.id },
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

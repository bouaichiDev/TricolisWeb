import { usePermission } from '@/shared/hooks/usePermission'

import type { ResourceType } from '../types/resource'
import { UnavailabilityList } from './UnavailabilityList'
import { WorkScheduleEditor } from './WorkScheduleEditor'

interface ResourceAvailabilityTabProps {
  resourceType: ResourceType
  resourceId: string
}

/**
 * Onglet « Disponibilités » d'une fiche ressource : horaires de travail puis indisponibilités.
 *
 * Lire exige `resources.availability.view` (et la lecture du type, déjà acquise sur la fiche) ;
 * sans elle, rien n'est monté — le serveur répondrait 403.
 */
export function ResourceAvailabilityTab({ resourceType, resourceId }: ResourceAvailabilityTabProps) {
  const canView = usePermission('resources.availability.view')

  if (!canView) return null

  return (
    <div className="flex flex-col gap-6">
      <WorkScheduleEditor resourceType={resourceType} resourceId={resourceId} />
      <UnavailabilityList resourceType={resourceType} resourceId={resourceId} />
    </div>
  )
}

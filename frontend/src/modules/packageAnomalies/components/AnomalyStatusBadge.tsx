import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/shared/utils/cn'

import type { AnomalyStatus } from '../types/packageAnomaly'

/**
 * Le statut d'une anomalie, avec le libellé du référentiel. La couleur dit seulement ce que
 * l'écran sait sans lire de code : résolue ou encore à traiter.
 */
export function AnomalyStatusBadge({ status }: { status: AnomalyStatus }) {
  return (
    <Badge variant="outline" className={cn('font-medium', status.final ? 'bg-muted text-muted-foreground border-border' : 'bg-warning/15 text-warning border-warning/30')}>
      {status.label}
    </Badge>
  )
}

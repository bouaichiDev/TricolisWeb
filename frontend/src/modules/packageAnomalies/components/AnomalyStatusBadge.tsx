import { useTranslation } from 'react-i18next'

import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/shared/utils/cn'

import type { AnomalyStatus } from '../types/packageAnomaly'

/**
 * Le statut d'une anomalie, avec le libellé du référentiel. La couleur dit seulement ce que
 * l'écran sait sans lire de code : résolue ou encore à traiter. `foundAtDepot` ajoute le fait du dépôt
 * à côté du statut, qu'il ne remplace pas : l'anomalie reste à décider par un responsable.
 */
export function AnomalyStatusBadge({ status, foundAtDepot = false }: { status: AnomalyStatus; foundAtDepot?: boolean }) {
  const { t } = useTranslation()

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge variant="outline" className={cn('font-medium', status.final ? 'bg-muted text-muted-foreground border-border' : 'bg-warning/15 text-warning border-warning/30')}>
        {status.label}
      </Badge>
      {foundAtDepot ? <Badge variant="outline" className="font-medium bg-warning/15 text-warning border-warning/30">{t('packageAnomalies.foundAtDepot')}</Badge> : null}
    </span>
  )
}

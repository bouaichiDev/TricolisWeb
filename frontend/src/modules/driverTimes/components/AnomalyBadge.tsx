import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/shared/components/ui/badge'

import type { ActivityAnomaly } from '../types/driverTime'

/** Une anomalie se lit : l'icône ne dit rien seule, et le texte ne dépend pas de la couleur. */
export function AnomalyBadge({ anomaly }: { anomaly: ActivityAnomaly | null }) {
  const { t } = useTranslation()

  if (anomaly === null) return <span className="text-muted-foreground">—</span>

  return (
    <Badge variant="outline" className="border-warning/30 bg-warning/15 text-warning">
      <AlertTriangle aria-hidden />
      {t(`driverTimes.anomaly.${anomaly}`)}
    </Badge>
  )
}

import { useTranslation } from 'react-i18next'

import type { Tour } from '@/modules/tours/types/tour'
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog'

import type { useConcludePlan } from './useConcludePlan'

export type PlanDecision = 'confirm' | 'abandon'

interface ConcludePlanDialogProps {
  /** Nulle quand la fenêtre est fermée. */
  deciding: PlanDecision | null
  onClose: () => void
  selected: Tour | null
  conclude: ReturnType<typeof useConcludePlan>
}

/**
 * Confirmer ou abandonner la composition en cours.
 *
 * Aucune des deux ne change le statut : confirmer rend la tournee telle
 * quelle, abandonner rend les commandes au pool. Elle reste au brouillon.
 */
export function ConcludePlanDialog({ deciding, onClose, selected, conclude }: ConcludePlanDialogProps) {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      open={deciding !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t(deciding === 'abandon' ? 'planning.abandonPlanTitle' : 'planning.confirmPlanTitle')}
      description={
        deciding === 'abandon'
          ? t('planning.abandonPlanBody', {
              count: (selected?.stops ?? []).flatMap((stop) => stop.orderServiceIds ?? []).length,
            })
          : t('planning.confirmPlanBody')
      }
      confirmLabel={t(deciding === 'abandon' ? 'planning.abandonPlan' : 'planning.confirmPlan')}
      variant={deciding === 'abandon' ? 'destructive' : 'default'}
      isPending={conclude.isPending}
      onConfirm={() => {
        if (selected !== null) {
          if (deciding === 'abandon') conclude.abandon(selected)
          else conclude.confirm(selected)
        }

        onClose()
      }}
    />
  )
}

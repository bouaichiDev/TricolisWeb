import { useTranslation } from 'react-i18next'

import { Badge } from '@/shared/components/ui/badge'

import type { CollectionFlags, CollectionSettings, DeclarationStatus } from '../types/collection'

const TONES = {
  success: 'bg-success/12 text-success border-success/25',
  warning: 'bg-warning/15 text-warning border-warning/30',
  danger: 'bg-destructive/12 text-destructive border-destructive/25',
  muted: 'bg-muted text-muted-foreground border-border',
} as const

/** Réglé seulement si le validé couvre l'attendu (`totals.settled`) : un déclaré ne règle rien. */
export function CollectionStatusBadge({ settled }: { settled: boolean }) {
  const { t } = useTranslation()

  return (
    <Badge variant="outline" className={settled ? TONES.success : TONES.warning}>
      {t(settled ? 'collections.status.settled' : 'collections.status.pending')}
    </Badge>
  )
}

export function CollectionFlagBadges({ flags }: { flags: CollectionFlags }) {
  const { t } = useTranslation()

  return (
    <span className="flex flex-wrap gap-1">
      {flags.pendingReview ? <Badge variant="outline" className={TONES.warning}>{t('collections.flags.pendingReview')}</Badge> : null}
      {flags.gap ? <Badge variant="outline" className={TONES.danger}>{t('collections.flags.gap')}</Badge> : null}
      {flags.possibleDuplicate ? <DuplicateBadge /> : null}
    </span>
  )
}

export function DuplicateBadge() {
  const { t } = useTranslation()

  return <Badge variant="outline" className={TONES.danger}>{t('collections.flags.possibleDuplicate')}</Badge>
}

const DECLARATION_TONES: Record<DeclarationStatus, string> = { declared: TONES.warning, validated: TONES.success, rejected: TONES.muted }

/** Libellé du serveur s'il le fournit, sinon le nôtre. */
export function DeclarationStatusBadge({ status, settings }: { status: DeclarationStatus; settings?: CollectionSettings }) {
  const { t } = useTranslation()
  const label = settings?.declarationStatuses.find((item) => item.code === status)?.label ?? t(`collections.declarationStatus.${status}`)

  return <Badge variant="outline" className={DECLARATION_TONES[status]}>{label}</Badge>
}

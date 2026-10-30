import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog'

interface CloseReceptionDialogProps {
  open: boolean
  pending: number
  isPending: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (partial: boolean) => void
}

/**
 * Clôturer fige les constats ; ce n'est pas une entrée en stock. S'il reste
 * des colis non constatés, la clôture est explicitement partielle.
 */
export function CloseReceptionDialog({ open, pending, isPending, onOpenChange, onConfirm }: CloseReceptionDialogProps) {
  const { t } = useTranslation()
  const partial = pending > 0

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('receptions.close.title')}
      description={partial ? t('receptions.close.partial', { count: pending }) : t('receptions.close.complete')}
      confirmLabel={partial ? t('receptions.close.confirmPartial') : t('receptions.close.confirm')}
      variant="default"
      isPending={isPending}
      onConfirm={() => onConfirm(partial)}
    />
  )
}

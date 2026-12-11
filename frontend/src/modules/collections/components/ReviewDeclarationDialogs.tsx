import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog'
import { ControlledField } from '@/shared/components/form/ControlledField'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'
import { useApiMessage } from '@/shared/hooks/useApiMessage'
import { formatMoney } from '@/shared/utils/format'

import { useRejectDeclaration, useValidateDeclaration } from '../hooks/useCollections'
import { rejectSchema, type RejectValues } from '../schemas/collectionForm'
import type { CollectionDeclaration } from '../types/collection'

interface DialogProps {
  declaration: CollectionDeclaration
  onClose: () => void
}

/** Valider fait compter le montant comme encaissé. Un 409 (déjà traitée) s'affiche tel quel. */
export function ValidateDeclarationDialog({ declaration, onClose }: DialogProps) {
  const { t } = useTranslation()
  const validate = useValidateDeclaration()
  const message = useApiMessage(validate.error)

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('collections.review.validateTitle')}
      description={
        <div className="flex flex-col gap-3">
          <p>{t('collections.review.validateDescription', { amount: formatMoney(declaration.amount, declaration.currencyCode) })}</p>
          <FormErrorSummary message={message} />
        </div>
      }
      confirmLabel={t('collections.actions.validate')}
      variant="default"
      isPending={validate.isPending}
      onConfirm={() => validate.mutate(declaration.id, { onSuccess: onClose })}
    />
  )
}

/** Refuser exige une justification de 3 à 500 caractères. */
export function RejectDeclarationDialog({ declaration, onClose }: DialogProps) {
  const { t } = useTranslation()
  const reject = useRejectDeclaration()
  const form = useForm<RejectValues>({ resolver: zodResolver(rejectSchema), defaultValues: { reason: '' } })
  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await reject.mutateAsync({ declarationId: declaration.id, reason: values.reason })
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('collections.review.rejectTitle')}</DialogTitle>
          <DialogDescription>{t('collections.review.rejectDescription', { amount: formatMoney(declaration.amount, declaration.currencyCode) })}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <Controller
            control={form.control}
            name="reason"
            render={({ field, fieldState }) => (
              <ControlledField label={t('collections.review.reason')} value={field.value} onChange={field.onChange} multiline required error={fieldState.error?.message} />
            )}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" variant="destructive" disabled={reject.isPending}>{t('collections.actions.reject')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

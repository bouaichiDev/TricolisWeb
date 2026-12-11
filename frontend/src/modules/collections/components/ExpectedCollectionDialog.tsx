import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, type Path } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { ControlledField } from '@/shared/components/form/ControlledField'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { DetailField } from '@/shared/components/layout/DetailField'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useSaveExpectedCollection } from '../hooks/useCollections'
import { expectedSchema, toAmount, type ExpectedValues } from '../schemas/collectionForm'
import type { Collection } from '../types/collection'

interface ExpectedCollectionDialogProps {
  orderServiceId: string
  /** L'encaissement existant, s'il y en a un : le dialogue le modifie. */
  collection: Collection | null
  /** Devise de la commande, montrée sans pouvoir la changer. */
  currencyCode: string | null
  onClose: () => void
}

/**
 * Créer ou modifier l'attendu d'un service. Le serveur refuse (409) un attendu sous ce qui est
 * déjà déclaré ou validé : son message s'affiche tel quel.
 */
export function ExpectedCollectionDialog({ orderServiceId, collection, currencyCode, onClose }: ExpectedCollectionDialogProps) {
  const { t } = useTranslation()
  const save = useSaveExpectedCollection(orderServiceId)
  const form = useForm<ExpectedValues>({
    resolver: zodResolver(expectedSchema),
    defaultValues: { expectedAmount: collection?.expectedAmount ?? '', beneficiary: collection?.beneficiary ?? '', reference: collection?.reference ?? '' },
  })
  const { formError, handleError, clearError } = useApiFormError(form)
  const currency = collection?.currencyCode || currencyCode

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await save.mutateAsync({ expectedAmount: toAmount(values.expectedAmount), beneficiary: values.beneficiary || null, reference: values.reference || null })
      onClose()
    } catch (error) {
      handleError(error)
    }
  })

  const field = (name: Path<ExpectedValues>, label: string, required = false) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field: input, fieldState }) => (
        <ControlledField label={label} value={input.value ?? ''} onChange={input.onChange} required={required} error={fieldState.error?.message} />
      )}
    />
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(collection ? 'collections.expected.editTitle' : 'collections.expected.createTitle')}</DialogTitle>
          <DialogDescription>{t('collections.expected.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          {field('expectedAmount', t('collections.fields.expected'), true)}
          <dl><DetailField label={t('collections.fields.currency')}>{currency}</DetailField></dl>
          {field('beneficiary', t('collections.fields.beneficiary'))}
          {field('reference', t('collections.fields.reference'))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={save.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

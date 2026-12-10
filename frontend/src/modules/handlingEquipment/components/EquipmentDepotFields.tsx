import type { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { useAgencyOptions, useDepotOptions } from '@/modules/orders/hooks/useOrderScope'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'

import { NO_DEPOT, type HandlingEquipmentFormValues } from './handlingEquipmentSchema'

/**
 * Dépôt d'attache, facultatif.
 *
 * Les dépôts n'existent que sous une agence : on choisit l'agence d'abord. Un
 * dépôt déjà posé reste proposé tel quel tant qu'on ne change pas d'agence —
 * la fiche ne dit pas de quelle agence il vient.
 */
export function EquipmentDepotFields({ form }: { form: UseFormReturn<HandlingEquipmentFormValues> }) {
  const { t } = useTranslation()
  const agencyId = form.watch('agencyId')
  const depotId = form.watch('depotId')

  const agencies = useAgencyOptions()
  const depots = useDepotOptions(agencyId)

  const kept = depotId !== NO_DEPOT && !depots.options.some((option) => option.value === depotId)

  return (
    <>
      <AsyncSelect
        label={t('handlingEquipment.fields.agency')}
        value={agencyId === '' ? NO_DEPOT : agencyId}
        onChange={(value) => {
          form.setValue('agencyId', value === NO_DEPOT ? '' : value, { shouldDirty: true })
          form.setValue('depotId', NO_DEPOT, { shouldDirty: true })
        }}
        options={[{ value: NO_DEPOT, label: t('handlingEquipment.none') }, ...agencies.options]}
        isLoading={agencies.isLoading}
        description={t('handlingEquipment.agencyHint')}
      />
      <AsyncSelect
        label={t('handlingEquipment.fields.depot')}
        value={depotId}
        onChange={(value) => form.setValue('depotId', value, { shouldDirty: true })}
        options={[
          { value: NO_DEPOT, label: t('handlingEquipment.none') },
          ...(kept ? [{ value: depotId, label: t('handlingEquipment.currentDepot') }] : []),
          ...depots.options,
        ]}
        isLoading={depots.isLoading}
        error={form.formState.errors.depotId?.message}
      />
    </>
  )
}

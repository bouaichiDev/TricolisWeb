import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'

import { useHomeDepotOptions } from '../hooks/useHomeDepotOptions'
import { NO_HOME_DEPOT } from '../utils/homeDepot'

interface HomeDepotFieldsProps {
  startDepotId: string
  endDepotId: string
  onChange: (name: 'startDepotId' | 'endDepotId', value: string) => void
  /** Refus du serveur (422), posé sous le champ fautif. */
  errors?: { startDepotId?: string; endDepotId?: string }
}

/**
 * Dépôts de départ et de retour d’une ressource.
 *
 * Un retour vide vaut le dépôt de départ : le dire sous le champ évite qu’on
 * le remplisse par précaution avec le même dépôt.
 */
export function HomeDepotFields({ startDepotId, endDepotId, onChange, errors }: HomeDepotFieldsProps) {
  const { t } = useTranslation()
  const depots = useHomeDepotOptions()
  const options = [{ value: NO_HOME_DEPOT, label: t('resources.depots.none') }, ...depots.options]

  return (
    <>
      <AsyncSelect
        label={t('resources.depots.start')}
        value={startDepotId}
        onChange={(value) => onChange('startDepotId', value)}
        options={options}
        isLoading={depots.isLoading}
        error={errors?.startDepotId}
      />
      <AsyncSelect
        label={t('resources.depots.end')}
        value={endDepotId}
        onChange={(value) => onChange('endDepotId', value)}
        options={options}
        isLoading={depots.isLoading}
        description={t('resources.depots.endHint')}
        error={errors?.endDepotId}
      />
    </>
  )
}

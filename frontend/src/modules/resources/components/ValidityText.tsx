import { useTranslation } from 'react-i18next'

import { formatDate } from '@/shared/utils/format'

/**
 * Période de validité d'une attribution ou d'une capacité.
 *
 * Une borne vide est ouverte : pas de début, rien n'est dit ; pas de fin, « sans
 * limite ». Dire « sans limite » vaut mieux qu'une case vide, qu'on prend pour
 * une donnée manquante.
 */
export function ValidityText({ validFrom, validTo }: { validFrom: string | null; validTo: string | null }) {
  const { t } = useTranslation()

  const parts = [
    validFrom ? t('resources.validFrom', { date: formatDate(validFrom) }) : null,
    validTo ? t('resources.validTo', { date: formatDate(validTo) }) : t('resources.unlimited'),
  ]

  return <span>{parts.filter((part) => part !== null).join(' · ')}</span>
}

import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'

import type { ReceptionException } from '../types/exceptional'

interface UnknownPackageReportsProps {
  rows: ReceptionException[]
  onCreate?: (row: ReceptionException) => void
  onLink?: (row: ReceptionException) => void
}

/**
 * Les colis inconnus signalés au dépôt (écart 2) encore à traiter. Le scan ne crée
 * rien : c'est ici, par un geste distinct, qu'un colis sans fiche est créé ou associé.
 */
export function UnknownPackageReports({ rows, onCreate, onLink }: UnknownPackageReportsProps) {
  const { t } = useTranslation()

  if (rows.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t('receptions.exceptional.reports')}</h3>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <div className="min-w-0">
              <span className="font-mono font-medium">{row.code}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {[row.resolutionLabel ?? row.statusLabel, formatDateTime(row.reportedAt), row.reportedBy].filter(Boolean).join(' · ')}
              </span>
              {row.comment ? <p className="text-muted-foreground">{row.comment}</p> : null}
            </div>
            <div className="flex gap-2">
              {onLink ? <Button size="sm" variant="outline" onClick={() => onLink(row)}>{t('receptions.exceptional.linkReported')}</Button> : null}
              {onCreate ? <Button size="sm" onClick={() => onCreate(row)}>{t('receptions.exceptional.createReported')}</Button> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

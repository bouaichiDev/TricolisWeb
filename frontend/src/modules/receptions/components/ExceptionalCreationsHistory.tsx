import { useTranslation } from 'react-i18next'

import { formatDateTime } from '@/shared/utils/format'

import type { ExceptionalCreation } from '../types/exceptional'

/** L'historique des créations exceptionnelles de la réception : quoi, pourquoi, qui, quand. */
export function ExceptionalCreationsHistory({ rows }: { rows: ExceptionalCreation[] }) {
  const { t } = useTranslation()

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('receptions.exceptional.historyEmpty')}</p>
  }

  return (
    <ul className="flex flex-col gap-3" aria-label={t('receptions.exceptional.history')}>
      {rows.map((row) => {
        const transport = row.incomingTransport
          ? [row.incomingTransport.truckPlate, row.incomingTransport.driverName, row.incomingTransport.carrier].filter(Boolean).join(' · ')
          : ''

        return (
          <li key={row.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">
                {row.kindLabel}
                {row.barcode ? ` : ${row.barcode}` : ''}
                {row.orderNumber ? ` (${row.orderNumber})` : ''}
              </span>
              <span className="text-xs text-muted-foreground">
                {[formatDateTime(row.createdAt), row.createdBy].filter(Boolean).join(' · ')}
              </span>
            </div>
            <p className="mt-1">{t('receptions.exceptional.reasonLabel', { reason: row.reason })}</p>
            {transport !== '' ? <p className="text-muted-foreground">{t('receptions.exceptional.transportLabel', { transport })}</p> : null}
          </li>
        )
      })}
    </ul>
  )
}

import type { TargetOperation } from '@/offline/outbox'

export const REPORT = 'reception.exception.report'

/** Un colis inconnu signalé, encore ouvert, tel que le serveur le sert (`ReceptionExceptionRows`). */
export interface ReceptionExceptionRow {
  [key: string]: unknown
  id: string
  receptionId: string
  code: string
  comment: string | null
  status: string
  hasPhoto: boolean
  reportedAt: string | null
}

/** Ce que l'agent voit : reçu par le serveur, ou encore sur l'appareil (jamais « traité » ici). */
export interface ExceptionView {
  key: string
  code: string
  comment: string | null
  stage: 'server' | 'device'
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Les exceptions ouvertes d'une réception : celles du serveur, puis les signalements en attente
 * d'envoi dont le code n'y est pas déjà (le serveur n'en garde qu'une ouverte par code).
 */
export function exceptionsOf(rows: readonly ReceptionExceptionRow[], operations: readonly TargetOperation[]): ExceptionView[] {
  const served: ExceptionView[] = rows.map((row) => ({ key: row.id, code: row.code, comment: row.comment, stage: 'server' }))
  const waiting = operations.filter((operation) => operation.type === REPORT && operation.status === 'pending')
  const local: ExceptionView[] = []

  for (const operation of waiting) {
    const code = String(operation.payload.code ?? '')
    if (code === '' || [...served, ...local].some((known) => same(known.code, code))) continue
    local.push({ key: operation.operationId, code, comment: typeof operation.payload.comment === 'string' ? operation.payload.comment : null, stage: 'device' })
  }

  return [...served, ...local]
}

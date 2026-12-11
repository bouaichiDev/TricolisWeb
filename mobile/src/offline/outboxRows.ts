import type { OutgoingOperation, PushResult } from './transport'

/** `resolved` : un conflit que l'agent a tranché en gardant la valeur du serveur. */
export type OutboxStatus = 'pending' | 'accepted' | 'rejected' | 'conflict' | 'resolved'

export interface NewOperation {
  type: string
  /** Sans `id` : une opération qui ne vise pas une entité du serveur (l'activité du chauffeur, retrouvée par sa clé client). */
  target?: { type: string; id?: string } | null
  payload: Record<string, unknown>
  /** Elles doivent être acceptées : rejetées, celle-ci l'est aussi. */
  dependsOn?: string[]
  /** L'ordre seul : elles doivent avoir une réponse du serveur, quelle qu'elle soit. */
  waitsFor?: string[]
  entityVersion?: number | null
}

export interface JournalEntry {
  operationId: string
  type: string
  status: OutboxStatus
  occurredAt: string
  message: string | null
}

/** Une opération telle que l'écran la recouvre sur l'état serveur. */
export interface TargetOperation {
  operationId: string
  type: string
  status: OutboxStatus
  payload: Record<string, unknown>
  entityVersion: number | null
  result: PushResult | null
  /** Heure de l'appareil quand l'opération a été faite. */
  occurredAt: string
}

export interface OperationRow {
  operation_id: string
  type: string
  status: OutboxStatus
  payload: string
  entity_version: number | null
  result: string | null
  occurred_at: string
}

export const toTargetOperation = (row: OperationRow): TargetOperation => ({
  operationId: row.operation_id, type: row.type, status: row.status, payload: JSON.parse(row.payload) as Record<string, unknown>,
  entityVersion: row.entity_version, result: row.result === null ? null : (JSON.parse(row.result) as PushResult), occurredAt: row.occurred_at,
})

export interface OutboxRow {
  operation_id: string
  type: string
  target_type: string | null
  target_id: string | null
  payload: string
  depends_on: string
  /** `depends_on` sans celles déjà acceptées, au moment de la lecture. */
  still_depending: string
  /** Celles de `waits_for` encore en attente sur l'appareil, au moment de la lecture. */
  still_waiting: string
  entity_version: number | null
  occurred_at: string
}

export const toOutgoing = (row: OutboxRow): OutgoingOperation => ({
  operationId: row.operation_id,
  type: row.type,
  target: row.target_type === null ? null : row.target_id === null ? { type: row.target_type } : { type: row.target_type, id: row.target_id },
  payload: JSON.parse(row.payload) as Record<string, unknown>,
  dependsOn: JSON.parse(row.still_depending) as string[],
  waitsFor: JSON.parse(row.still_waiting) as string[],
  occurredAtDevice: row.occurred_at,
  entityVersion: row.entity_version,
})

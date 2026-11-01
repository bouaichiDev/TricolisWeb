/**
 * Le contrat du protocole de synchronisation (version 1), côté application.
 * `httpTransport` le parle au serveur ; les tests le parlent à un faux
 * serveur en mémoire qui en respecte les règles (idempotence, curseurs).
 */
export type PushOutcome = 'accepted' | 'rejected' | 'conflict' | 'retry'

export interface OutgoingOperation {
  operationId: string
  type: string
  target: { type: string; id?: string } | null
  payload: Record<string, unknown>
  dependsOn: string[]
  /** L'ordre seul : ces opérations doivent avoir une réponse du serveur, quelle qu'elle soit. */
  waitsFor?: string[]
  occurredAtDevice: string
  entityVersion: number | null
}

export interface PushResult {
  operationId: string
  result: PushOutcome
  code?: string
  message?: string
  data?: unknown
  version?: number
  current?: unknown
}

export type EntityRows = Record<string, ({ id: string } & Record<string, unknown>)[]>

export interface Referentials {
  statuses: { source: string; code: string; label: string; position: number; requiresReason: boolean }[]
  transitions: { source: string; from: string; to: string }[]
  settings: Record<string, unknown>
}

export interface BootstrapPage {
  referentials: Referentials | null
  entities: EntityRows
  complete: boolean
  next: string | null
  cursor: string
}

/**
 * Une réception présente dans `upserts` (ou une page de téléchargement)
 * arrive toujours avec la liste complète de ses colis : ceux du cache qui n'y
 * sont plus sont retirés. Les référentiels accompagnent chaque page.
 */
export interface ChangesPage {
  referentials?: Referentials | null
  upserts: EntityRows
  tombstones: { type: string; id: string }[]
  cursor: string
}

export interface MediaUpload {
  sha256: string
  path: string
  operationId: string
}

export interface SyncTransport {
  push(operations: OutgoingOperation[]): Promise<PushResult[]>
  /** Envoie un média ; le renvoi du même fichier rend le même document. */
  uploadMedia(media: MediaUpload): Promise<{ documentId: string }>
  bootstrap(scope: string, after?: string | null): Promise<BootstrapPage>
  changes(scope: string, since: string): Promise<ChangesPage>
}

/**
 * Pourquoi le serveur n'a pas répondu : réseau (on réessaie plus tard), jeton
 * expiré (`auth`) ou accès fermé (`revoked`) — dans ces deux cas l'outbox est
 * gardée, rien n'est perdu —, périmètre refusé (`scope`), panne serveur, ou
 * demande refusée telle quelle (`invalid` : la renvoyer à l'identique
 * échouerait toujours).
 */
export type TransportFailure = 'network' | 'auth' | 'revoked' | 'scope' | 'server' | 'invalid'

export class TransportError extends Error {
  constructor(public readonly kind: TransportFailure, message: string = kind) {
    super(message)
    this.name = 'TransportError'
  }
}

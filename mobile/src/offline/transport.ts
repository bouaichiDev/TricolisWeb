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
  /** L'empreinte des instantanés servis, si le serveur la donne dès le téléchargement. */
  etag?: string | null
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
  /** L'empreinte des instantanés (tournées, lignes, retours, activités, emplacements), à renvoyer au prochain appel. */
  etag?: string | null
  /** Les instantanés n'ont pas changé : ils sont omis, l'appareil garde les siens (absent ne veut pas dire vide). */
  snapshotsUnchanged?: boolean
}

export interface MediaUpload {
  sha256: string
  path: string
  operationId: string
  /** Sa taille, si elle est connue (compteurs de diagnostic). */
  size?: number
}

export interface SyncTransport {
  push(operations: OutgoingOperation[]): Promise<PushResult[]>
  /** Envoie un média ; le renvoi du même fichier rend le même document. */
  uploadMedia(media: MediaUpload): Promise<{ documentId: string }>
  bootstrap(scope: string, after?: string | null): Promise<BootstrapPage>
  changes(scope: string, since: string, etag?: string | null): Promise<ChangesPage>
}

/**
 * Pourquoi le serveur n'a pas répondu : réseau (on réessaie plus tard), jeton
 * expiré (`auth`) ou accès fermé (`revoked`) — dans ces deux cas l'outbox est
 * gardée, rien n'est perdu —, périmètre retiré (`scope`), panne temporaire
 * (`server` : toute réponse qui n'est pas une décision explicite du protocole),
 * lot refusé tel quel (`invalid` : un 422, le renvoyer à l'identique échouerait
 * toujours), application trop ancienne (`upgrade` : le passage s'arrête, la file
 * reste) ou curseur trop vieux (`resync` : `changes` ne sert plus ce périmètre).
 */
export type TransportFailure = 'network' | 'auth' | 'revoked' | 'scope' | 'server' | 'invalid' | 'upgrade' | 'resync'

/**
 * Précise une panne temporaire, là où la classe ne suffit pas : un délai dépassé
 * (`network`, mais le fichier envoyé est peut-être en cause) ou le débit du serveur
 * (`server`, un 429 : rien à reprocher à ce qui était envoyé). La classe seule reste valable.
 */
export type TransportReason = 'timeout' | 'rate_limited'

export class TransportError extends Error {
  constructor(public readonly kind: TransportFailure, message: string = kind, public readonly reason: TransportReason | null = null) {
    super(message)
    this.name = 'TransportError'
  }
}

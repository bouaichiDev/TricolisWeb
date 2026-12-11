import type { SessionState } from '@/auth/session'
import type { SyncReport } from '@/offline/syncEngine'

interface BackgroundDeps {
  session: { readonly current: SessionState; restore(): Promise<void>; end(reason: 'expired' | 'revoked'): Promise<void> }
  engine: { run(): Promise<SyncReport> }
  /** Un indice seulement : sans réseau, inutile de réveiller quoi que ce soit. */
  online: () => Promise<boolean>
}

export type BackgroundOutcome = 'skipped' | 'done' | 'failed'

/**
 * Un passage opportuniste, quand le système réveille l'application : aucune
 * promesse de régularité, rien à l'écran. Hors ligne ou sans session, il ne fait
 * rien. Le verrou du moteur est en mémoire et le système peut lancer ce passage
 * dans un autre contexte JS que l'écran : deux passages peuvent se croiser, et
 * c'est le serveur qui garantit qu'un `operationId` ne s'applique qu'une fois.
 */
export async function backgroundPass({ session, engine, online }: BackgroundDeps): Promise<BackgroundOutcome> {
  if (session.current.status === 'loading') await session.restore()
  if (session.current.status !== 'signedIn') return 'skipped'
  if (!(await online().catch(() => false))) return 'skipped'

  const report = await engine.run()
  if (report.error === 'auth') await session.end('expired')
  if (report.error === 'revoked') await session.end('revoked')
  return report.error === null ? 'done' : 'failed'
}

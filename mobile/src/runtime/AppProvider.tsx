import NetInfo from '@react-native-community/netinfo'
import { createContext, type ReactNode, useContext, useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import type { SessionState } from '@/auth/session'
import type { SyncSnapshot } from '@/sync/syncRunner'

import type { AppServices } from './services'

// Par défaut, NetInfo interroge un serveur de Google à intervalle régulier pour dire si Internet répond : batterie et données pour rien,
// puisque seule la réponse de notre API fait foi. Il reste prévenu par le système des changements de réseau.
NetInfo.configure({ reachabilityShouldRun: () => false })

const ServicesContext = createContext<AppServices | null>(null)

/**
 * Donne la session et la synchronisation aux écrans. Une session ouverte
 * déclenche une synchronisation, comme le retour du réseau ou de
 * l'application au premier plan (qui relit aussi le profil, permissions et
 * périmètres ont pu changer) : NetInfo n'est qu'un indice, seule la réponse du
 * serveur compte. Tant que l'application est active, une minuterie reprend ce qui attend.
 */
export function AppProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  const { session, runner } = services
  const signedIn = useSyncExternalStore((listener) => session.subscribe(listener), () => session.current).status === 'signedIn'

  useEffect(() => {
    if (!signedIn) return undefined
    runner.resume()
    runner.setForeground(AppState.currentState !== 'background')
    void runner.sync()

    const network = NetInfo.addEventListener((state) => { if (state.isConnected) void runner.sync() })
    const foreground = AppState.addEventListener('change', (state) => {
      runner.setForeground(state === 'active')
      if (state !== 'active') return
      void runner.sync()
      void session.refresh().catch(() => undefined)
    })

    return () => {
      network()
      foreground.remove()
      runner.stop()
    }
  }, [signedIn, runner, session])

  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext)
  if (services === null) throw new Error('AppProvider manquant.')
  return services
}

export function useSession(): { state: SessionState; session: AppServices['session'] } {
  const { session } = useServices()
  const state = useSyncExternalStore((listener) => session.subscribe(listener), () => session.current)
  return { state, session }
}

export function useSync(): { snapshot: SyncSnapshot; runner: AppServices['runner'] } {
  const { runner } = useServices()
  const snapshot = useSyncExternalStore((listener) => runner.subscribe(listener), () => runner.snapshot)
  return { snapshot, runner }
}

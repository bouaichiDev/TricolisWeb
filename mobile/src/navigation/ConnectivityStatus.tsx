import { useNetInfo } from '@react-native-community/netinfo'
import { useRouter } from 'expo-router'
import { useState } from 'react'

import { connectivityView, isStale } from '@/connectivity/connectivity'
import { useSync } from '@/runtime/AppProvider'
import { ConnectivityIndicator, ConnectivityPanel } from '@/ui'

/**
 * L'indicateur de connexion, branché : NetInfo prévient des changements de réseau, le `SyncRunner` de ce que le serveur a répondu. Aucune
 * interrogation de plus : c'est le passage déclenché par ces changements (`AppProvider`) qui fait foi. Seule l'ouverture du panneau peut
 * demander une réponse fraîche, si la dernière a plus d'une minute.
 */
export function ConnectivityStatus() {
  const { snapshot, runner } = useSync()
  const reading = useNetInfo()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const view = connectivityView(reading, snapshot)

  function show() {
    setOpen(true)
    if (isStale(view, Date.now())) void runner.sync()
  }

  return (
    <>
      <ConnectivityIndicator view={view} onPress={show} />
      <ConnectivityPanel
        visible={open}
        view={view}
        onSync={() => { void runner.sync() }}
        onDetails={() => {
          setOpen(false)
          router.push('/sync')
        }}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

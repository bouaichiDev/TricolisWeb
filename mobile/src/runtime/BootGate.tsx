import { type ReactNode, useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { BrandLogo, ErrorState, spacing, usePalette } from '@/ui'

interface BootGateProps<T> {
  create: () => Promise<T>
  /** Après la création : lancé sans attendre (la session se relit, l'écran s'affiche déjà). */
  onReady?: (services: T) => void
  children: (services: T) => ReactNode
}

/**
 * Le démarrage : le logo et un indicateur, puis l'application. Si la base ne s'ouvre
 * pas (migration, disque plein), un écran le dit et propose de réessayer : jamais un
 * indicateur sans fin. Hors de `SafeAreaProvider` : rien ici ne lit les zones sûres.
 */
export function BootGate<T>({ create, onReady, children }: BootGateProps<T>) {
  const palette = usePalette()
  const [services, setServices] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    create().then((created) => {
      if (!alive) return
      setServices(created)
      onReady?.(created)
    }, () => {
      if (alive) setFailed(true)
    })
    return () => { alive = false }
  }, [create, onReady, attempt])

  if (services !== null) return <>{children(services)}</>

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <BrandLogo kind="symbol" width={64} />
      {failed
        ? <ErrorState title={fr.boot.title} message={fr.boot.message} retryLabel={fr.boot.retry} onRetry={() => { setFailed(false); setAttempt(attempt + 1) }} testID="boot-error" retryTestID="boot-retry" />
        : <ActivityIndicator color={palette.primary} testID="boot-loading" />}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.lg },
})

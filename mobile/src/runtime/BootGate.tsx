import { type ReactNode, useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { Banner, Button, spacing, usePalette } from '@/ui'

interface BootGateProps<T> {
  create: () => Promise<T>
  /** Après la création : lancé sans attendre (la session se relit, l'écran s'affiche déjà). */
  onReady?: (services: T) => void
  children: (services: T) => ReactNode
}

/**
 * Le démarrage : un indicateur, puis l'application. Si la base ne s'ouvre pas
 * (migration, disque plein), un écran le dit et propose de réessayer : jamais un
 * indicateur sans fin.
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
      {failed ? (
        <View style={styles.error} testID="boot-error">
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.boot.title}</Text>
          <Banner tone="danger" message={fr.boot.message} />
          <Button label={fr.boot.retry} onPress={() => { setFailed(false); setAttempt(attempt + 1) }} testID="boot-retry" />
        </View>
      ) : <ActivityIndicator color={palette.primary} testID="boot-loading" />}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  error: { gap: spacing.md, alignSelf: 'stretch' },
  title: { fontSize: 22, fontWeight: '700' },
})

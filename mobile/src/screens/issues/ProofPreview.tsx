import { useEffect, useState } from 'react'
import { Image, Modal, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { Banner, Button, spacing } from '@/ui'

/** Regarder une preuve gardée sur l'appareil : déchiffrée le temps de l'affichage, la copie est effacée à la fermeture. */
export function ProofPreview({ path, onClose }: { path: string | null; onClose: () => void }) {
  const { openProof } = useServices()
  const [opened, setOpened] = useState<{ path: string; uri: string } | null>(null)
  const [failedPath, setFailedPath] = useState<string | null>(null)
  const uri = opened !== null && opened.path === path ? opened.uri : null

  useEffect(() => {
    if (path === null) return undefined
    let release: (() => Promise<void>) | null = null
    let alive = true
    openProof(path).then((file) => {
      release = file.release
      if (alive) setOpened({ path, uri: file.uri })
      else void file.release().catch(() => undefined)
    }, () => {
      if (alive) setFailedPath(path)
    })
    return () => {
      alive = false
      void release?.().catch(() => undefined)
    }
  }, [path, openProof])

  return (
    <Modal visible={path !== null} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {uri !== null ? <Image source={{ uri }} style={styles.image} resizeMode="contain" testID="proof-image" /> : <View style={styles.image} />}
        {failedPath !== null && failedPath === path ? <Banner tone="warning" message={fr.issues.unreadableFile} testID="proof-unreadable" /> : null}
        <Button label={fr.issues.closeFile} variant="secondary" onPress={onClose} testID="proof-close" />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', padding: spacing.md, gap: spacing.md },
  image: { flex: 1 },
})

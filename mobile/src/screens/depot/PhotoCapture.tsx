import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef, useState } from 'react'
import { Modal, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import type { Photo } from '@/depot/receptions/commands'
import { storePhoto } from '@/runtime/photos'
import { storageMessage } from '@/runtime/storageMessage'
import { Banner, Button, spacing } from '@/ui'

interface PhotoCaptureProps {
  visible: boolean
  onTaken: (photo: Photo) => void
  onClose: () => void
}

/** Prend une photo de constat, la range sur l'appareil et rend son empreinte. */
export function PhotoCapture({ visible, onTaken, onClose }: PhotoCaptureProps) {
  const [permission, requestPermission] = useCameraPermissions()
  const camera = useRef<CameraView>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function take() {
    setBusy(true)
    setFailure(null)
    try {
      const picture = await camera.current?.takePictureAsync({ quality: 0.8, skipProcessing: false })
      if (picture?.uri) onTaken(await storePhoto(picture.uri))
      onClose()
    } catch (error) {
      // Disque plein, clé perdue : on le dit, l'écran reste ouvert et rien n'est compté comme pris.
      setFailure(storageMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {permission?.granted ? (
          <CameraView ref={camera} style={styles.camera} facing="back" />
        ) : (
          <View style={styles.message}>
            <Banner tone="warning" message={fr.receptions.camera.denied} />
            <Button label={fr.receptions.camera.allow} icon="camera" onPress={() => { void requestPermission() }} />
          </View>
        )}
        <View style={styles.footer}>
          {failure ? <Banner tone="danger" message={failure} testID="photo-error" /> : null}
          {permission?.granted ? <Button label={fr.receptions.check.photo} icon="camera" busy={busy} onPress={take} /> : null}
          <Button label={fr.receptions.camera.close} icon="close" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  message: { flex: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  footer: { padding: spacing.lg, gap: spacing.sm },
})

import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef, useState } from 'react'
import { Modal, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import type { Photo } from '@/depot/receptions/commands'
import { storePhoto } from '@/runtime/photos'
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

  async function take() {
    setBusy(true)
    try {
      const picture = await camera.current?.takePictureAsync({ quality: 0.6, skipProcessing: false })
      if (picture?.uri) onTaken(await storePhoto(picture.uri))
      onClose()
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
            <Button label={fr.receptions.camera.allow} onPress={() => { void requestPermission() }} />
          </View>
        )}
        <View style={styles.footer}>
          {permission?.granted ? <Button label={fr.receptions.check.photo} busy={busy} onPress={take} /> : null}
          <Button label={fr.receptions.camera.close} variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  message: { flex: 1, justifyContent: 'center', padding: spacing.md, gap: spacing.md },
  footer: { padding: spacing.md, gap: spacing.sm },
})

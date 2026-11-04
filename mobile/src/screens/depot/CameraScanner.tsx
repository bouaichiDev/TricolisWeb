import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef } from 'react'
import { Modal, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { Banner, Button, radius, spacing } from '@/ui'

interface CameraScannerProps {
  visible: boolean
  onCode: (code: string) => void
  onClose: () => void
}

/** Lecture d'un code par la caméra, quand il n'y a pas de douchette. Un code lu ferme la vue. */
export function CameraScanner({ visible, onCode, onClose }: CameraScannerProps) {
  const [permission, requestPermission] = useCameraPermissions()
  const read = useRef(false)

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => { read.current = false }}>
      <View style={styles.root}>
        {permission?.granted ? (
          <View style={styles.camera}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['code128', 'code39', 'ean13', 'qr', 'datamatrix'] }}
              onBarcodeScanned={({ data }) => {
                if (read.current) return
                read.current = true
                onCode(data)
                onClose()
              }}
            />
            <View pointerEvents="none" style={styles.overlay}><View style={styles.frame} /></View>
          </View>
        ) : (
          <View style={styles.message}>
            <Banner tone="warning" message={fr.receptions.camera.denied} />
            <Button label={fr.receptions.camera.allow} icon="camera" onPress={() => { void requestPermission() }} />
          </View>
        )}
        <View style={styles.footer}>
          <Button label={fr.receptions.camera.close} icon="close" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  frame: { width: '75%', aspectRatio: 1.6, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: radius.md },
  message: { flex: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  footer: { padding: spacing.lg },
})

import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef } from 'react'
import { Modal, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { Banner, Button, spacing } from '@/ui'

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
        ) : (
          <View style={styles.message}>
            <Banner tone="warning" message={fr.receptions.camera.denied} />
            <Button label={fr.receptions.camera.allow} onPress={() => { void requestPermission() }} />
          </View>
        )}
        <View style={styles.footer}>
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
  footer: { padding: spacing.md },
})

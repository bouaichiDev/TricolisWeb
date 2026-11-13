import { CameraView, useCameraPermissions } from 'expo-camera'
import { type ReactNode, useRef } from 'react'
import { Modal, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { EntryMode } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { Banner, Button, radius, spacing } from '@/ui'

interface CameraScannerProps {
  visible: boolean
  /** `mode` vaut toujours `camera` : le geste le dit à l'audit. */
  onCode: (code: string, mode: EntryMode) => void
  onClose: () => void
  /** En série : la vue reste ouverte entre deux codes, et le même code vu en boucle ne compte qu'une fois. */
  continuous?: boolean
  /** Le retour du dernier scan, par-dessus l'image. */
  overlay?: ReactNode
}

/** Le temps de retirer le colis du cadre : le capteur relit le même code tant qu'il le voit. */
const SAME_CODE_MS = 2500

/** Lecture d'un code par la caméra, quand il n'y a pas de douchette. Sans `continuous`, un code lu ferme la vue. */
export function CameraScanner({ visible, onCode, onClose, continuous = false, overlay }: CameraScannerProps) {
  const [permission, requestPermission] = useCameraPermissions()
  const read = useRef(false)
  const last = useRef<{ code: string; at: number } | null>(null)
  const { bottom } = useSafeAreaInsets()

  function scanned(data: string) {
    if (continuous) {
      const now = Date.now()
      if (last.current?.code === data && now - last.current.at < SAME_CODE_MS) return
      last.current = { code: data, at: now }
      return onCode(data, 'camera')
    }
    if (read.current) return
    read.current = true
    onCode(data, 'camera')
    onClose()
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => { read.current = false; last.current = null }}>
      <View style={styles.root}>
        {permission?.granted ? (
          <View style={styles.camera}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['code128', 'code39', 'ean13', 'qr', 'datamatrix'] }}
              onBarcodeScanned={({ data }) => scanned(data)}
            />
            <View pointerEvents="none" style={styles.overlay}><View style={styles.frame} /></View>
          </View>
        ) : (
          <View style={styles.message}>
            <Banner tone="warning" message={fr.receptions.camera.denied} />
            <Button label={fr.receptions.camera.allow} icon="camera" onPress={() => { void requestPermission() }} />
          </View>
        )}
        <View style={[styles.footer, { paddingBottom: spacing.lg + bottom }]}>
          {overlay}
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
  footer: { padding: spacing.lg, gap: spacing.sm },
})

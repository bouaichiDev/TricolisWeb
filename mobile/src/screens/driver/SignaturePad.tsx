import { useMemo, useRef, useState } from 'react'
import { PanResponder, StyleSheet, View, type ViewInstance } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { captureRef } from 'react-native-view-shot'

import { fr } from '@/i18n/fr'
import { storePhoto } from '@/runtime/photos'
import { storageMessage } from '@/runtime/storageMessage'
import { Banner, Button, radius, spacing, usePalette } from '@/ui'

interface SignaturePadProps {
  onSigned: (signature: { path: string; sha256: string }) => void
  onCleared: () => void
}

/**
 * La signature tactile du destinataire : tracée au doigt, rendue en PNG dans
 * le dossier privé de l'application (jamais un stockage partagé), avec son
 * empreinte pour l'envoi. Effacer recommence.
 */
export function SignaturePad({ onSigned, onCleared }: SignaturePadProps) {
  const palette = usePalette()
  const pad = useRef<ViewInstance>(null)
  const [paths, setPaths] = useState<string[]>([])
  const [failure, setFailure] = useState<string | null>(null)

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      // Un nouveau trait après « Valider » invalide la signature retenue : il faudra valider de nouveau.
      onCleared()
      const { locationX, locationY } = event.nativeEvent
      setPaths((current) => [...current, `M${locationX.toFixed(1)},${locationY.toFixed(1)}`])
    },
    onPanResponderMove: (event) => {
      const { locationX, locationY } = event.nativeEvent
      setPaths((current) => [...current.slice(0, -1), `${current.at(-1) ?? ''} L${locationX.toFixed(1)},${locationY.toFixed(1)}`])
    },
  }), [onCleared])

  async function capture() {
    if (paths.length === 0) return
    setFailure(null)
    try {
      const uri = await captureRef(pad, { format: 'png', quality: 1, result: 'tmpfile' })
      onSigned(await storePhoto(uri, 'png'))
    } catch (error) {
      setFailure(storageMessage(error))
    }
  }

  return (
    <View style={styles.wrap}>
      <View ref={pad} collapsable={false} style={[styles.pad, { borderColor: palette.border, backgroundColor: '#FFFFFF' }]} {...responder.panHandlers} testID="signature-pad">
        <Svg width="100%" height="100%">
          {paths.map((d, index) => <Path key={index} d={d} stroke="#111111" strokeWidth={3} fill="none" />)}
        </Svg>
      </View>
      {failure ? <Banner tone="danger" message={failure} testID="signature-error" /> : null}
      <View style={styles.row}>
        <Button label={fr.delivery.proof.clear} variant="secondary" onPress={() => { setPaths([]); onCleared() }} testID="signature-clear" />
        <Button label={fr.delivery.proof.sign} variant="secondary" onPress={() => { void capture() }} testID="signature-capture" />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  pad: { height: 180, borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: spacing.sm },
})

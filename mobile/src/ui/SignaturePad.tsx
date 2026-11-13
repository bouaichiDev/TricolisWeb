import { useEffect, useMemo, useRef, useState } from 'react'
import { PanResponder, StyleSheet, View, type ViewInstance } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { captureRef } from 'react-native-view-shot'

import { fr } from '@/i18n/fr'
import { storePhoto } from '@/runtime/photos'
import { storageMessage } from '@/runtime/storageMessage'

import { Banner } from './Banner'
import { Button } from './Button'
import { Text } from './Text'
import { radius, spacing, type, usePalette } from './theme'

/** Le temps que le dernier trait soit dessiné avant la capture. */
const AFTER_STROKE_MS = 60

interface SignaturePadProps {
  onSigned: (signature: { path: string; sha256: string }) => void
  onCleared: () => void
  /** Une signature est déjà retenue, rouverte après une fermeture : le trait n'est plus à l'écran, l'image si. */
  kept?: boolean
}

/**
 * La signature tactile (destinataire d'une livraison, agent qui clôture une réception) : tracée au doigt, retenue dès le doigt levé, sans bouton à trouver. Rendue en PNG dans
 * le dossier privé de l'application (jamais un stockage partagé), avec son empreinte pour l'envoi. La ligne et la consigne sont
 * hors de l'image capturée. Effacer recommence.
 */
export function SignaturePad({ onSigned, onCleared, kept = false }: SignaturePadProps) {
  const palette = usePalette()
  const pad = useRef<ViewInstance>(null)
  const [paths, setPaths] = useState<string[]>([])
  const [failure, setFailure] = useState<string | null>(null)
  // Chaque doigt levé : l'image retenue est refaite, une fois le dernier trait dessiné.
  const [strokes, setStrokes] = useState(0)

  useEffect(() => {
    if (strokes === 0) return undefined
    // Effacé ou repris pendant la capture : son image, devenue fausse, n'est pas retenue.
    let current = true
    const timer = setTimeout(() => {
      setFailure(null)
      captureRef(pad, { format: 'png', quality: 1, result: 'tmpfile' })
        .then((uri) => storePhoto(uri, 'png'))
        .then((signature) => { if (current) onSigned(signature) })
        .catch((error: unknown) => setFailure(storageMessage(error)))
    }, AFTER_STROKE_MS)
    return () => { current = false; clearTimeout(timer) }
  }, [strokes, onSigned])

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      // Un nouveau trait invalide l'image retenue : elle sera refaite au doigt levé, avec tous les traits.
      onCleared()
      setStrokes(0)
      const { locationX, locationY } = event.nativeEvent
      setPaths((current) => [...current, `M${locationX.toFixed(1)},${locationY.toFixed(1)}`])
    },
    onPanResponderMove: (event) => {
      const { locationX, locationY } = event.nativeEvent
      setPaths((current) => [...current.slice(0, -1), `${current.at(-1) ?? ''} L${locationX.toFixed(1)},${locationY.toFixed(1)}`])
    },
    onPanResponderRelease: () => setStrokes((count) => count + 1),
  }), [onCleared])

  return (
    <View style={styles.wrap}>
      <View style={styles.frame}>
        <View ref={pad} collapsable={false} style={[styles.pad, { borderColor: palette.border, backgroundColor: '#FFFFFF' }]} {...responder.panHandlers} testID="signature-pad">
          <Svg width="100%" height="100%">
            {paths.map((d, index) => <Path key={index} d={d} stroke="#111111" strokeWidth={3} fill="none" />)}
          </Svg>
        </View>
        <View pointerEvents="none" style={styles.guide}>
          {paths.length === 0 ? <Text style={[type.small, { color: '#5B6670' }]}>{kept ? fr.delivery.proof.signatureKept : fr.delivery.proof.sign}</Text> : null}
          <View style={styles.baseline} />
        </View>
      </View>
      {failure ? <Banner tone="danger" message={failure} testID="signature-error" /> : null}
      <Button
        label={fr.delivery.proof.clear}
        icon="undo"
        variant="tertiary"
        inline
        disabled={paths.length === 0 && !kept}
        onPress={() => { setPaths([]); setStrokes(0); onCleared() }}
        testID="signature-clear"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  frame: { height: 220 },
  pad: { flex: 1, borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  guide: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.xl, gap: spacing.xs },
  baseline: { height: 1, backgroundColor: '#9AA4AD' },
})

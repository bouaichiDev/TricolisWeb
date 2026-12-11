import { StyleSheet, Text as NativeText, type TextProps } from 'react-native'

import { type } from './theme'

/** Le texte de l'application : Barlow par défaut, sans oublier un écran. Le style reçu l'emporte. */
export function Text({ style, ...props }: TextProps) {
  return <NativeText style={[styles.base, style]} {...props} />
}

const styles = StyleSheet.create({ base: { fontFamily: type.body.fontFamily } })

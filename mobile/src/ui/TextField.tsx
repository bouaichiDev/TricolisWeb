import type { Ref } from 'react'
import { StyleSheet, Text, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native'

import { font, radius, spacing, touchTarget, usePalette } from './theme'

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string
  ref?: Ref<TextInputInstance>
}

export function TextField({ label, ref, ...input }: TextFieldProps) {
  const palette = usePalette()

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={palette.muted}
        style={[styles.input, { color: palette.text, backgroundColor: palette.surface, borderColor: palette.border }]}
        {...input}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: font.small, fontWeight: '600' },
  input: { minHeight: touchTarget, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.md, fontSize: font.body },
})

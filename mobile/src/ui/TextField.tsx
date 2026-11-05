import { type ReactNode, type Ref, useState } from 'react'
import { StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { control, radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string
  ref?: Ref<TextInputInstance>
  icon?: IconName
  /** Un bouton dans le champ (caméra du scan). */
  trailing?: ReactNode
  hint?: string | null
  error?: string | null
}

export function TextField({ label, ref, icon, trailing, hint, error, onFocus, onBlur, ...input }: TextFieldProps) {
  const palette = usePalette()
  const [focused, setFocused] = useState(false)
  const borderColor = error ? palette.danger : focused ? palette.primary : palette.borderStrong

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      <View style={[styles.box, { backgroundColor: palette.surface, borderColor }, focused && styles.focused]}>
        {icon ? <Icon name={icon} size={18} color={palette.muted} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={palette.muted}
          style={[styles.input, { color: palette.text }]}
          onFocus={(event) => { setFocused(true); onFocus?.(event) }}
          onBlur={(event) => { setFocused(false); onBlur?.(event) }}
          {...input}
        />
        {trailing}
      </View>
      {error ? <Text style={[styles.note, { color: palette.danger }]}>{error}</Text> : null}
      {hint && !error ? <Text style={[styles.note, { color: palette.muted }]}>{hint}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { ...type.label },
  box: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, borderWidth: 1, borderRadius: radius.sm, paddingLeft: spacing.md },
  focused: { borderWidth: 2, paddingLeft: spacing.md - 1 },
  input: { flex: 1, minHeight: control.md - 4, paddingVertical: spacing.xs, paddingRight: spacing.md, fontFamily: type.body.fontFamily, fontSize: type.body.fontSize },
  note: { ...type.caption },
})

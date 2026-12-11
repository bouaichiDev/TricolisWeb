import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { fr } from '@/i18n/fr'
import { useSession } from '@/runtime/AppProvider'
import { useKeyboardVisible } from '@/runtime/useKeyboardVisible'
import { Banner, BrandLogo, Button, FacetEdge, IconButton, KeyboardSafe, spacing, Text, TextField, usePalette } from '@/ui'
import { type } from '@/ui/theme'

/**
 * La connexion : la plaque anthracite porte le logo, le formulaire vient sur la zone claire, sous le pouce.
 * Clavier ouvert, la plaque se réduit au symbole pour garder champs et bouton à l'écran.
 */
export function LoginScreen() {
  const { state, session } = useSession()
  const palette = usePalette()
  const keyboard = useKeyboardVisible()
  // Écran court ou clavier ouvert : la plaque cède la place, le bouton reste à l'écran.
  const short = useWindowDimensions().height < 720
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [arrival] = useState(() => new Animated.Value(0))

  // Le seul mouvement non demandé de l'application : l'arrivée du formulaire, sauf si l'agent réduit les animations.
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      Animated.timing(arrival, { toValue: 1, duration: reduced ? 0 : 420, useNativeDriver: true }).start()
    })
  }, [arrival])

  const signedOut = state.status === 'signedOut' ? state : null

  async function submit() {
    if (email.trim() === '' || password === '') return setMissing(true)
    setMissing(false)
    setBusy(true)
    try {
      await session.login({ email: email.trim(), password })
    } finally {
      setBusy(false)
      setPassword('')
    }
  }

  const slide = { opacity: arrival, transform: [{ translateY: arrival.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }

  return (
    <View style={[styles.root, { backgroundColor: palette.anthracite }]}>
      <StatusBar style="light" />
      <View style={[styles.under, { backgroundColor: palette.surface }]} />
      <SafeAreaView style={styles.root}>
        <KeyboardSafe>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
            <View style={keyboard ? styles.plateCompact : styles.plate}>
              <BrandLogo kind={keyboard ? 'symbol' : 'full'} on="dark" width={keyboard ? 56 : short ? 112 : 190} />
            </View>
            <Animated.View style={[styles.sheet, slide]}>
              <FacetEdge color={palette.surface} accent={palette.primary} span={keyboard ? 0.5 : short ? 0.6 : 1} />
              <View style={[styles.form, { backgroundColor: palette.surface }]}>
                <Text accessibilityRole="header" style={[type.display, { color: palette.text }]}>{fr.login.title}</Text>
                <Text style={[type.body, styles.subtitle, { color: palette.muted }]}>{fr.login.subtitle}</Text>
                {signedOut?.notice ? <Banner tone="warning" message={fr.login.notices[signedOut.notice]} testID="login-notice" /> : null}
                {signedOut && signedOut.pending > 0 ? <Banner tone="info" message={fr.login.pendingKept(signedOut.pending)} testID="login-pending" /> : null}
                {signedOut?.accountChange ? (
                  <>
                    <Banner tone="danger" message={fr.accountChange.message(signedOut.accountChange.operations, signedOut.accountChange.media)} testID="login-account-change" />
                    <Button label={fr.accountChange.keep} onPress={() => { void session.cancelAccountChange() }} testID="login-account-keep" />
                    <Button label={fr.accountChange.confirm} variant="danger" onPress={() => { void session.confirmAccountChange() }} testID="login-account-confirm" />
                  </>
                ) : null}
                {missing ? <Banner tone="danger" message={fr.login.required} /> : null}
                {signedOut?.error && !missing ? <Banner tone="danger" message={signedOut.error} testID="login-error" /> : null}
                <TextField
                  label={fr.login.email}
                  icon="mail"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                  testID="login-email"
                />
                <TextField
                  label={fr.login.password}
                  icon="lock"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!revealed}
                  autoCapitalize="none"
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={submit}
                  testID="login-password"
                  trailing={(
                    <IconButton
                      icon={revealed ? 'eyeOff' : 'eye'}
                      accessibilityLabel={revealed ? fr.login.hidePassword : fr.login.showPassword}
                      color={palette.muted}
                      onPress={() => setRevealed((value) => !value)}
                      testID="login-password-toggle"
                    />
                  )}
                />
                <View style={styles.action}>
                  <Button label={fr.login.submit} size="lg" onPress={submit} busy={busy} testID="login-submit" />
                </View>
                {keyboard || short ? null : <Text style={[type.small, { color: palette.muted }]}>{fr.login.forgotten}</Text>}
              </View>
            </Animated.View>
          </ScrollView>
        </KeyboardSafe>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  under: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 },
  scroll: { flexGrow: 1, justifyContent: 'flex-end' },
  plate: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.page, paddingTop: spacing.md },
  plateCompact: { paddingHorizontal: spacing.page, paddingTop: spacing.md },
  sheet: { flexGrow: 0 },
  form: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  subtitle: { marginTop: -spacing.sm, marginBottom: spacing.xs },
  action: { marginTop: spacing.xs },
})

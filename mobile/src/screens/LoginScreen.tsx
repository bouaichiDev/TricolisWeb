import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { useSession } from '@/runtime/AppProvider'
import { Banner, BrandHero, Button, Screen, TextField } from '@/ui'

export function LoginScreen() {
  const { state, session } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)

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

  return (
    <Screen
      title={fr.login.title}
      subtitle={fr.login.subtitle}
      hero={<BrandHero />}
      footer={<Button label={fr.login.submit} onPress={submit} busy={busy} testID="login-submit" />}
    >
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
        testID="login-email"
      />
      <TextField
        label={fr.login.password}
        icon="lock"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
        testID="login-password"
      />
    </Screen>
  )
}

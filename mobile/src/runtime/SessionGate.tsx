import { type Href, useRouter, useSegments } from 'expo-router'
import { useEffect } from 'react'

import type { SessionState } from '@/auth/session'

import { useSession } from './AppProvider'

/** L'écran où la session doit être, ou `null` si l'écran courant convient. */
export function targetFor(state: SessionState, top: string | undefined): Href | null {
  if (state.status === 'loading') return null
  if (state.status === 'signedOut') return top === '(auth)' ? null : '/login'
  if (state.status === 'choosing') return '/organization'

  const { spaces } = state.profile
  if (top === 'depot' && spaces.includes('depot')) return null
  if (top === 'driver' && spaces.includes('driver')) return null
  if (top === 'sync' || top === 'issues') return null

  return spaces.includes('depot') ? '/depot' : '/driver'
}

/** Garde les routes : chaque changement de session renvoie au bon écran. */
export function SessionGate() {
  const { state } = useSession()
  const segments = useSegments()
  const router = useRouter()
  const top = segments[0] as string | undefined

  useEffect(() => {
    const target = targetFor(state, top)
    if (target !== null) router.replace(target)
  }, [state, top, router])

  return null
}

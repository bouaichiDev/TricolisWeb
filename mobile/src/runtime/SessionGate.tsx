import { type Href, useRouter, useSegments } from 'expo-router'
import { useEffect, useRef, useState } from 'react'

import type { SessionState } from '@/auth/session'
import { bootTarget } from '@/driver/resume/resumable'

import { useServices, useSession } from './AppProvider'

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

/**
 * Garde les routes : chaque changement de session renvoie au bon écran. À l'ouverture d'une session de chauffeur, on regarde d'abord sur l'appareil s'il y a une
 * activité à reprendre : une seule rouvre son écran, plusieurs proposent le choix. Une fois par compte : ensuite, le chauffeur va où il veut.
 */
export function SessionGate() {
  const { state } = useSession()
  const { resume } = useServices()
  const segments = useSegments()
  const router = useRouter()
  const top = segments[0] as string | undefined
  const [checked, setChecked] = useState<string | null>(null)
  // L'écran à rouvrir au-dessus de l'accueil du chauffeur, une fois celui-ci affiché : avant, la redirection habituelle l'écraserait.
  const above = useRef<string | null>(null)
  const signedIn = state.status === 'signedIn' ? state.profile : null
  const owner = signedIn === null ? null : `${signedIn.user.id}|${signedIn.organization.id ?? ''}`
  const waiting = signedIn !== null && checked !== owner

  useEffect(() => {
    if (signedIn === null || owner === null || checked === owner) return undefined
    let current = true
    const read = signedIn.spaces.includes('driver') ? resume.plan({ userId: signedIn.user.id, organizationId: signedIn.organization.id ?? '' }) : Promise.resolve(null)
    void read.catch(() => null).then((plan) => {
      if (!current) return
      above.current = plan === null ? null : bootTarget(plan)
      setChecked(owner)
    })
    return () => { current = false }
  }, [signedIn, owner, checked, resume, router])

  useEffect(() => {
    if (waiting) return
    if (above.current !== null) {
      if (top !== 'driver') return router.replace('/driver')
      const href = above.current
      above.current = null
      return router.push(href as Href)
    }
    const target = targetFor(state, top)
    if (target !== null) router.replace(target)
  }, [state, top, router, waiting])

  return null
}

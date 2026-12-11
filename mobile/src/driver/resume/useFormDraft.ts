import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { useServices, useSession } from '@/runtime/AppProvider'

import type { DraftKind, DraftOwner, DraftTarget } from './drafts'

/** Assez court pour qu'une fermeture brutale ne perde presque rien, assez long pour ne pas écrire à chaque lettre d'un mot. */
const WRITE_AFTER_MS = 150

interface FormDraft<T> {
  value: T
  update: (change: (current: T) => T) => void
  /** Le brouillon a été relu : tant que ce n'est pas fait, on ne l'écrase pas. */
  ready: boolean
  /** Enregistré ou annulé : le brouillon n'a plus d'objet. */
  discard: () => Promise<void>
}

/**
 * L'état d'un formulaire d'une prestation, gardé dans SQLite pendant la saisie. Ouvrir le formulaire crée le brouillon, ce qui permet de le rouvrir au redémarrage ;
 * le rouvrir rend ce qui avait été saisi. Hors d'une session, il reste en mémoire : rien à restaurer.
 */
export function useFormDraft<T>(kind: DraftKind, target: DraftTarget | null, blank: () => T): FormDraft<T> {
  const { drafts } = useServices()
  const { state } = useSession()
  const owner: DraftOwner | null = state.status === 'signedIn' ? { userId: state.profile.user.id, organizationId: state.profile.organization.id ?? '' } : null
  const ownerKey = owner === null ? null : `${owner.userId}|${owner.organizationId}`
  const serviceId = target?.serviceId ?? null
  const [value, setValue] = useState<T>(blank)
  const [ready, setReady] = useState(false)
  const latest = useRef({ owner, target, value })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)
  const blankRef = useRef(blank)

  useEffect(() => { latest.current = { owner, target, value } })
  useEffect(() => { blankRef.current = blank })

  const flush = useCallback(async () => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
    const { owner: who, target: on, value: data } = latest.current
    if (!dirty.current || who === null || on === null) return
    dirty.current = false
    await drafts.save(who, { ...on, kind, step: null, data }).catch(() => { dirty.current = true })
  }, [drafts, kind])

  useEffect(() => {
    let current = true
    if (serviceId === null) {
      void Promise.resolve().then(() => { if (current) { setValue(blankRef.current()); setReady(false) } })
      return () => { current = false }
    }
    void (async () => {
      const who = latest.current.owner
      const found = who === null ? null : await drafts.get<T>(who, kind, serviceId).catch(() => null)
      if (!current) return
      setValue(found?.data ?? blankRef.current())
      setReady(true)
      // Ouvert sans rien saisir : il se rouvrira quand même.
      if (found === null) dirty.current = true
      void flush()
    })()
    return () => { current = false }
  }, [drafts, kind, ownerKey, serviceId, flush])

  // Une sortie vers l'arrière-plan peut être la dernière : on écrit tout de suite.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => { if (status !== 'active') void flush() })
    return () => subscription.remove()
  }, [flush])

  const update = useCallback((change: (current: T) => T) => {
    setValue((current) => {
      const next = change(current)
      latest.current = { ...latest.current, value: next }
      return next
    })
    dirty.current = true
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, WRITE_AFTER_MS)
  }, [flush])

  const discard = useCallback(async () => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
    dirty.current = false
    const { owner: who, target: on } = latest.current
    if (who !== null && on !== null) await drafts.remove(who, kind, on.serviceId).catch(() => undefined)
  }, [drafts, kind])

  return { value, update, ready, discard }
}

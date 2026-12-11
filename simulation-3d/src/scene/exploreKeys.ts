/**
 * Clavier du mode Explorer : ZQSD (AZERTY), WASD (QWERTY) et flèches.
 * Pendant l'exploration, les flèches ne changent plus d'étape.
 */
import { useEffect, useRef } from 'react'

export function useExploreKeys(active: boolean) {
  const state = useRef({ forward: 0, strafe: 0 })
  useEffect(() => {
    if (!active) {
      state.current = { forward: 0, strafe: 0 }
      return
    }
    const down = new Set<string>()
    const update = () => {
      const has = (...k: string[]) => k.some((x) => down.has(x))
      state.current = {
        forward: (has('KeyW', 'KeyZ', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0),
        strafe: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'KeyQ', 'ArrowLeft') ? 1 : 0),
      }
    }
    const onDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      down.add(e.code)
      update()
    }
    const onUp = (e: KeyboardEvent) => { down.delete(e.code); update() }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [active])
  return state
}

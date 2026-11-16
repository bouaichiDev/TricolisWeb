/**
 * Accès de test (lecture seule) exposé sur `window.__simDebug` : position
 * écran d'un objet (pour cliquer réellement dans le canevas) et cadence
 * d'affichage mesurée. Aucune donnée n'est modifiable par ce biais.
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector3 } from 'three'
import { useSim } from './simContextValue'

export interface SimDebug {
  project: (name: string) => { x: number; y: number; visible: boolean } | null
  fps: () => number
  frames: () => number
  /** Avancement (0 → 1) de l'animation de l'étape affichée. */
  progress: () => number
}

declare global {
  interface Window { __simDebug?: SimDebug }
}

export function DebugBridge() {
  const { scene, camera, gl } = useThree()
  const { frame } = useSim()
  const frames = useRef(0)
  const samples = useRef<number[]>([])

  useFrame(() => {
    frames.current += 1
    const now = performance.now()
    samples.current.push(now)
    while (samples.current.length && now - samples.current[0] > 2000) samples.current.shift()
  })

  useEffect(() => {
    window.__simDebug = {
      project: (name) => {
        const obj = scene.getObjectByName(name)
        if (!obj) return null
        const v = obj.getWorldPosition(new Vector3())
        v.project(camera)
        const rect = gl.domElement.getBoundingClientRect()
        return {
          x: rect.left + ((v.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - v.y) / 2) * rect.height,
          visible: obj.visible && v.z < 1,
        }
      },
      fps: () => {
        const s = samples.current
        return s.length > 1 ? ((s.length - 1) * 1000) / (s[s.length - 1] - s[0]) : 0
      },
      frames: () => frames.current,
      progress: () => frame.current.t,
    }
    return () => { delete window.__simDebug }
  }, [scene, camera, gl, frame])

  return null
}

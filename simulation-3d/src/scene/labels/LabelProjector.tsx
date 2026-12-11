/**
 * Dans le canevas : projette chaque étiquette à l'écran et met à jour
 * directement le style de son élément DOM (aucun re-rendu React).
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo } from 'react'
import { Vector3 } from 'three'
import { useSim } from '../simContextValue'
import { anchorOf } from './anchors'
import type { LabelRegistry } from './registry'

export function LabelProjector({ registry }: { registry: LabelRegistry }) {
  const { frame } = useSim()
  const { camera, size } = useThree()
  const v = useMemo(() => new Vector3(), [])

  useFrame(() => {
    const f = frame.current
    for (const spec of registry.specs) {
      const el = registry.elements.get(spec.key)
      if (!el) continue
      const anchor = anchorOf(f, spec)
      if (!anchor) {
        el.style.display = 'none'
        continue
      }
      v.set(anchor.pos[0], anchor.pos[1], anchor.pos[2]).project(camera)
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
        el.style.display = 'none'
        continue
      }
      const x = ((v.x + 1) / 2) * size.width
      const y = ((1 - v.y) / 2) * size.height
      el.style.display = ''
      el.style.opacity = String(anchor.opacity)
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`
    }
  })

  return null
}

/**
 * Affiche un modèle du catalogue, normalisé (orientation, échelle, sol).
 * Les GLB sont chargés depuis `public/models` (aucune ressource distante,
 * pas de décodeur Draco).
 */
import type { ReactNode } from 'react'
import type { ModelKey } from './catalog'
import { useFittedModel } from './useFittedModel'

export function Model({ name, position, rotation = 0, scale = 1, children }: {
  name: ModelKey; position?: [number, number, number]; rotation?: number; scale?: number; children?: ReactNode
}) {
  const { root } = useFittedModel(name)
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={scale}>
      <primitive object={root} />
      {children}
    </group>
  )
}

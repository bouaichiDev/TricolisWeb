/**
 * Personnage : modèle GLB animé par squelette, avec un personnage
 * procédural le temps du chargement.
 */
import { Suspense, type RefObject } from 'react'
import type { Group } from 'three'
import { ProceduralCharacter } from './ProceduralCharacter'
import { SkinnedCharacter } from './SkinnedCharacter'

export function Character({ id, state }: { id: string; state: RefObject<Group | null> }) {
  return (
    <Suspense fallback={<ProceduralCharacter id={id} state={state} />}>
      <SkinnedCharacter id={id} state={state} />
    </Suspense>
  )
}

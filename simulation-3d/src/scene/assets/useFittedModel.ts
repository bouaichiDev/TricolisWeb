/**
 * Chargement d'un modèle du catalogue, normalisé et éventuellement recoloré
 * (matériaux propres à l'instance). Préchargement des GLB.
 */
import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import type { Object3D } from 'three'
import { CHARACTERS, MODELS, type ModelKey } from './catalog'
import { fitModel, ownMaterials } from './fit'

/** `tint` doit être une fonction stable (définie au niveau du module). */
export function useFittedModel(key: ModelKey, tint?: (root: Object3D) => void) {
  const gltf = useGLTF(MODELS[key].url, false)
  return useMemo(() => {
    const fitted = fitModel(gltf.scene, MODELS[key].fit)
    if (tint) {
      ownMaterials(fitted.root)
      tint(fitted.root)
    }
    return fitted
  }, [gltf.scene, key, tint])
}

export function preloadModels() {
  for (const m of Object.values(MODELS)) useGLTF.preload(m.url, false)
}

export function preloadCharacters() {
  for (const url of Object.values(CHARACTERS)) useGLTF.preload(url, false)
}

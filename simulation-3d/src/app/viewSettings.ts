/**
 * Réglages d'affichage : niveau graphique et mode de caméra.
 * Le niveau graphique est mémorisé localement (confort de l'utilisateur).
 */
import { useCallback, useState } from 'react'

export type Quality = 'high' | 'medium' | 'low'
export type CameraMode = 'cinematic' | 'free' | 'third-person' | 'aerial' | 'explore'

export interface QualityPreset {
  label: string
  dpr: [number, number]
  shadows: boolean
  shadowMap: number
  softShadows: boolean
  ambientOcclusion: boolean
  bloom: boolean
  antialias: boolean
  /** Densité du décor (arbres, véhicules garés, accessoires). */
  decor: number
}

export const QUALITY: Record<Quality, QualityPreset> = {
  high: { label: 'Élevé', dpr: [1, 2], shadows: true, shadowMap: 4096, softShadows: true, ambientOcclusion: true, bloom: true, antialias: true, decor: 1 },
  medium: { label: 'Moyen', dpr: [1, 1.5], shadows: true, shadowMap: 2048, softShadows: false, ambientOcclusion: false, bloom: true, antialias: true, decor: 0.7 },
  low: { label: 'Faible', dpr: [0.75, 1], shadows: false, shadowMap: 1024, softShadows: false, ambientOcclusion: false, bloom: false, antialias: false, decor: 0.35 },
}

export const CAMERA_MODES: Record<CameraMode, { label: string; hint: string }> = {
  cinematic: { label: 'Cinématique', hint: 'La caméra suit l’action de chaque étape' },
  free: { label: 'Libre', hint: 'Rotation, zoom et déplacement à la souris' },
  'third-person': { label: '3e personne', hint: 'Suit le personnage sélectionné (ou celui qui agit)' },
  aerial: { label: 'Aérienne', hint: 'Vue générale de la plateforme' },
  explore: { label: 'Explorer', hint: 'Visite libre à hauteur d’homme : ZQSD / flèches, glisser pour regarder' },
}

const KEY = 'tricolis-sim-quality'

function readQuality(): Quality {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'high' || v === 'medium' || v === 'low') return v
  } catch { /* stockage indisponible : valeur par défaut */ }
  return 'medium'
}

export function useViewSettings() {
  const [quality, setQualityState] = useState<Quality>(readQuality)
  const [cameraMode, setCameraMode] = useState<CameraMode>('cinematic')
  const setQuality = useCallback((q: Quality) => {
    setQualityState(q)
    try { localStorage.setItem(KEY, q) } catch { /* ignoré */ }
  }, [])
  return { quality, setQuality, cameraMode, setCameraMode }
}

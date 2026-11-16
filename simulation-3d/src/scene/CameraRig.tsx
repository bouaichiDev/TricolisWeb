/**
 * Caméra : vue isométrique contrôlable (rotation, zoom, déplacement) et
 * cadrages automatiques par étape, désactivables depuis l'en-tête.
 *
 * La carte d'étape couvre le bord gauche de la scène : le cadrage est décalé
 * (focal offset) pour centrer l'action dans la partie restée visible.
 */
import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef } from 'react'
import type { PerspectiveCamera } from 'three'
import type { CameraPreset } from '@/sim/model/types'
import { CAMERA_PRESETS } from './cameraPresets'
import { useSim } from './simContextValue'

/** Largeurs (px) masquées par la carte d'étape (gauche) et le terminal mobile (droite). */
const CARD_INSET = 410
const PHONE_INSET = 250

/**
 * `follow` : véhicule en déplacement pendant l'étape ; la caméra automatique
 * l'accompagne en conservant l'angle du cadrage.
 */
export function CameraRig({ preset, auto, resetKey, follow }: { preset: CameraPreset; auto: boolean; resetKey: number; follow: string | null }) {
  const controls = useRef<CameraControls>(null)
  const first = useRef(true)
  const { size, camera } = useThree()
  const { frame: simFrame } = useSim()

  const frame = useCallback((name: CameraPreset, smooth: boolean) => {
    const c = controls.current
    if (!c) return
    const { pos, target } = CAMERA_PRESETS[name]
    const distance = Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2])
    const fov = ((camera as PerspectiveCamera).fov * Math.PI) / 180
    const visibleWidth = 2 * distance * Math.tan(fov / 2) * (size.width / size.height)
    const left = Math.min(CARD_INSET, size.width * 0.45)
    const right = size.width >= 768 ? Math.min(PHONE_INSET, size.width * 0.25) : 0
    const shift = ((left - right) / 2 / size.width) * visibleWidth
    void c.setLookAt(...pos, ...target, smooth)
    void c.setFocalOffset(-shift, 0, 0, smooth)
  }, [camera, size.width, size.height])

  useEffect(() => {
    if (!auto && !first.current) return
    frame(preset, !first.current)
    first.current = false
  }, [preset, auto, frame])

  useEffect(() => {
    if (resetKey) frame('overview', true)
  }, [resetKey, frame])

  useFrame(() => {
    const c = controls.current
    if (!c) return
    const f = simFrame.current
    const following = auto && follow !== null && f.t > 0 && f.t < 1
    // Lissage court pendant le suivi : sinon la caméra décroche du véhicule à pleine vitesse.
    c.smoothTime = following ? 0.12 : 0.6
    const pose = following ? f.placements.vehicles[follow] : null
    if (pose) void c.moveTo(pose.x, 0, pose.z, true)
  })

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={6}
      maxDistance={120}
      maxPolarAngle={Math.PI / 2.15}
      smoothTime={0.6}
      draggingSmoothTime={0.15}
    />
  )
}

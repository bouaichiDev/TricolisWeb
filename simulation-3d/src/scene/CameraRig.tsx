/**
 * Caméra à cinq modes :
 * - Cinématique : cadrage de l'étape puis suivi de l'action (véhicule en
 *   trajet, porteur et son colis, transpalette), transitions douces ;
 * - Libre : la souris seule pilote ;
 * - 3e personne : derrière le personnage sélectionné (ou celui qui agit) ;
 * - Aérienne : vue générale ;
 * - Explorer : à hauteur d'homme, ZQSD / WASD / flèches, glisser pour regarder.
 * Les cadrages compensent la carte d'étape (gauche) et le terminal (droite).
 */
import { CameraControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef } from 'react'
import { Vector3, type PerspectiveCamera } from 'three'
import type { CameraMode } from '@/app/viewSettings'
import type { CameraPreset } from '@/sim/model/types'
import { CAMERA_PRESETS } from './cameraPresets'
import { useExploreKeys } from './exploreKeys'
import { useSim } from './simContextValue'
import { mainActor } from './mainActor'

const CARD_INSET = 410
const PHONE_INSET = 250
const AERIAL = { pos: [6, 78, 52] as [number, number, number], target: [2, 0, -4] as [number, number, number] }
const EXPLORE_START = { pos: [2.5, 1.7, -5.2] as [number, number, number], target: [2.5, 1.7, -14] as [number, number, number] }

export function CameraRig({ preset, mode, resetKey, follow, selectedId }: {
  preset: CameraPreset; mode: CameraMode; resetKey: number; follow: string | null; selectedId: string | null
}) {
  const controls = useRef<CameraControls>(null)
  const first = useRef(true)
  const { size, camera } = useThree()
  const { frame: simFrame } = useSim()
  const keys = useExploreKeys(mode === 'explore')
  const tmp = useRef(new Vector3())

  const lookAt = useCallback((pos: [number, number, number], target: [number, number, number], smooth: boolean, inset = true) => {
    const c = controls.current
    if (!c) return
    const distance = Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2])
    const fov = ((camera as PerspectiveCamera).fov * Math.PI) / 180
    const visibleWidth = 2 * distance * Math.tan(fov / 2) * (size.width / size.height)
    const left = Math.min(CARD_INSET, size.width * 0.45)
    const right = size.width >= 768 ? Math.min(PHONE_INSET, size.width * 0.25) : 0
    void c.setLookAt(...pos, ...target, smooth)
    void c.setFocalOffset(inset ? -((left - right) / 2 / size.width) * visibleWidth : 0, 0, 0, smooth)
  }, [camera, size.width, size.height])

  // Réglages propres à chaque mode.
  useEffect(() => {
    const c = controls.current
    if (!c) return
    const fp = mode === 'explore'
    c.minDistance = fp ? 0.05 : 4
    c.maxDistance = fp ? 0.05 : 140
    c.azimuthRotateSpeed = fp ? -0.35 : 1
    c.polarRotateSpeed = fp ? -0.35 : 1
    c.maxPolarAngle = fp ? Math.PI * 0.8 : Math.PI / 2.1
    if (mode === 'aerial') lookAt(AERIAL.pos, AERIAL.target, true, false)
    if (fp) lookAt(EXPLORE_START.pos, EXPLORE_START.target, true, false)
  }, [mode, lookAt])

  // Cadrage d'étape (cinématique) ; au premier rendu, cadrage immédiat.
  useEffect(() => {
    if (mode !== 'cinematic' && !first.current) return
    const { pos, target } = CAMERA_PRESETS[preset]
    lookAt(pos, target, !first.current)
    first.current = false
  }, [preset, mode, lookAt])

  useEffect(() => {
    if (resetKey) lookAt(AERIAL.pos, AERIAL.target, true, false)
  }, [resetKey, lookAt])

  useFrame((_, dt) => {
    const c = controls.current
    if (!c) return
    const f = simFrame.current
    if (mode === 'explore') {
      const { forward, strafe } = keys.current
      if (forward) void c.forward(forward * dt * 6, false)
      if (strafe) void c.truck(strafe * dt * 6, 0, false)
      c.getTarget(tmp.current)
      if (Math.abs(tmp.current.y - 1.7) > 1e-3) void c.moveTo(tmp.current.x, 1.7, tmp.current.z, false)
      return
    }
    if (mode === 'third-person') {
      const who = selectedId && f.placements.actors[selectedId]?.visible ? selectedId : mainActor(f)
      const a = who ? f.placements.actors[who] : null
      if (!a) return
      c.smoothTime = 0.35
      void c.setLookAt(a.x - Math.sin(a.facing) * 5, 3.2, a.z - Math.cos(a.facing) * 5, a.x, 1.2, a.z, true)
      return
    }
    if (mode !== 'cinematic') { c.smoothTime = 0.6; return }
    const pose = follow ? f.placements.vehicles[follow] : null
    if (pose && f.t > 0 && f.t < 1) {
      c.smoothTime = 0.12
      void c.moveTo(pose.x, 0, pose.z, true)
      return
    }
    c.smoothTime = 0.7
    const who = mainActor(f)
    const a = who ? f.placements.actors[who] : null
    if (a && f.t > 0 && f.t < 1 && a.posture !== 'idle') {
      const { target } = CAMERA_PRESETS[preset]
      // Suivi partiel : on reste dans la zone de l'étape, recentrée vers l'action.
      void c.moveTo(target[0] + (a.x - target[0]) * 0.6, target[1], target[2] + (a.z - target[2]) * 0.6, true)
    }
  })

  return <CameraControls ref={controls} makeDefault minDistance={4} maxDistance={140} maxPolarAngle={Math.PI / 2.1} smoothTime={0.6} draggingSmoothTime={0.15} />
}

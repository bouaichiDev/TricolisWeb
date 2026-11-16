/**
 * Porteur (Quaternius, CC0) et fourgon (PuKkBuMXDD, CC-BY 3.0) en GLB,
 * normalisés dans le repère de la simulation (avant = +X, arrière contre le
 * quai), avec roues animées, portes arrière et livrée Tricolis.
 */
import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import type { Group } from 'three'
import { VEHICLES } from '@/sim/data/parties'
import { MODELS } from '@/scene/assets/catalog'
import { fitModel } from '@/scene/assets/fit'
import { signBoard } from '../../textures'
import { rigVehicle, type Wheel } from './rigVehicle'

const DIMS = { truck: [6.0, 3.05, 2.45], van: [4.25, 2.35, 2.1] } as const

export interface GlbRefs { onWheels: (w: Wheel[]) => void; onDoor: (i: number, g: Group | null) => void; onOpening: (g: Group | null) => void }

export function GlbVehicle({ id, bind }: { id: string; bind: GlbRefs }) {
  const kind = VEHICLES[id].kind
  const def = MODELS[kind]
  const gltf = useGLTF(def.url, false)
  const rig = useMemo(() => {
    const dims = DIMS[kind]
    const { root } = fitModel(gltf.scene, { rotY: def.fit.rotY, dims: [dims[0], dims[1], dims[2]], minX: def.fit.minX })
    const r = rigVehicle(root)
    return { root, body: r.body, wheels: r.wheels }
  }, [gltf.scene, kind, def])
  useEffect(() => bind.onWheels(rig.wheels), [rig, bind])

  const { min, max } = rig.body
  const W = max.z - min.z
  const rearX = min.x
  const y0 = kind === 'truck' ? 0.75 : 0.55
  const H = (kind === 'truck' ? max.y - 0.35 : max.y - 0.35) - y0
  const door = W / 2 - 0.08
  const livery = kind === 'truck' ? { x: rearX + 2.0, y: 1.85, w: 3.4, h: 0.85 } : { x: rearX + 1.25, y: 1.25, w: 2.1, h: 0.55 }

  return (
    <group>
      <primitive object={rig.root} />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[livery.x, livery.y, s * (W / 2 + 0.012)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[livery.w, livery.h]} />
          <meshStandardMaterial map={signBoard('TRICOLIS', `${id} · ${VEHICLES[id].plate}`)} roughness={0.5} />
        </mesh>
      ))}
      <group ref={(g) => bind.onOpening(g)} visible={false}>
        <mesh position={[rearX - 0.006, y0 + H / 2, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[W - 0.16, H]} />
          <meshStandardMaterial color="#14171c" roughness={1} />
        </mesh>
      </group>
      {[-1, 1].map((s, i) => (
        <group key={`door${s}`} ref={(g) => bind.onDoor(i, g)} position={[rearX - 0.01, y0, s * (W / 2 - 0.06)]} visible={false}>
          <mesh position={[-0.03, H / 2, (-s * door) / 2]} castShadow>
            <boxGeometry args={[0.05, H, door]} />
            <meshStandardMaterial color="#e5e7eb" roughness={0.45} metalness={0.15} />
          </mesh>
          <mesh position={[-0.06, H / 2, -s * (door - 0.12)]}>
            <boxGeometry args={[0.03, H * 0.85, 0.05]} />
            <meshStandardMaterial color="#6b7280" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

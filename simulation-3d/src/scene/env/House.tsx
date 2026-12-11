/**
 * Maison du destinataire (Quaternius, CC0) recolorée, avec une porte d'entrée
 * animée : elle s'ouvre quand le destinataire sort sur le perron et se
 * referme quand il rentre.
 */
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Color, type Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { easeInOut } from '@/sim/engine/positions'
import type { World } from '@/sim/model/types'
import { useFittedModel } from '../assets/useFittedModel'
import { signBoard } from '../textures'
import { useSim } from '../simContextValue'

const HOUSE = { x: 34, z: -15.4, door: { x: 33.15, z: -11.05 } }
const TINT: Record<string, string> = { Grey: '#e9dfc9', DarkGrey: '#8f3b1b', White: '#f8fafc' }

function tint(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[]) {
      if (TINT[m.name]) m.color = new Color(TINT[m.name])
    }
  })
}

const outside = (w: World) => ['customer-porch', 'customer-door'].includes(w.actors['rcp-client']?.spot ?? '')

export function House() {
  const { frame } = useSim()
  const { root } = useFittedModel('house', tint)
  const door = useRef<Group>(null)

  useFrame(() => {
    const f = frame.current
    const a = outside(f.before) ? 1 : 0
    const b = outside(f.after) ? 1 : 0
    const open = a + (b - a) * easeInOut(Math.min(f.t * 2.5, 1))
    if (door.current) door.current.rotation.y = -open * 1.6
  })

  return (
    <group>
      <primitive object={root} position={[HOUSE.x, 0, HOUSE.z]} />
      <group ref={door} position={[HOUSE.door.x - 0.5, 0.32, HOUSE.door.z]}>
        <mesh position={[0.5, 1.05, 0]} castShadow>
          <boxGeometry args={[1.0, 2.1, 0.07]} />
          <meshStandardMaterial color="#7c2d12" roughness={0.6} />
        </mesh>
        <mesh position={[0.86, 1.05, 0.05]}>
          <sphereGeometry args={[0.04, 10, 8]} />
          <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.2} />
        </mesh>
      </group>
      <mesh position={[38.8, 1.6, -8.0]}>
        <planeGeometry args={[3.2, 0.8]} />
        <meshBasicMaterial map={signBoard('12 rue des Tilleuls', 'Bron · destinataire', '#134e4a', '#2dd4bf')} toneMapped={false} />
      </mesh>
    </group>
  )
}

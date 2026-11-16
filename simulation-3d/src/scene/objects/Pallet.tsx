/**
 * Palette (1,2 × 0,8 m) portant sa propre référence `PAL-…`.
 * Les colis posés dessus la suivent ; ils gardent chacun leur identité.
 */
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Suspense, useRef } from 'react'
import type { Group } from 'three'
import type { PalletState } from '@/sim/model/types'
import { Model } from '../assets/Model'
import { palletLabel } from '../textures'
import { useSim } from '../simContextValue'

const SLATS = [-0.5, -0.25, 0, 0.25, 0.5]

export function Pallet({ pallet }: { pallet: PalletState }) {
  const { frame, selectedId, select, hoveredId, hover: setHovered } = useSim()
  const group = useRef<Group>(null)
  const hover = hoveredId === pallet.id
  const selected = selectedId === pallet.id

  useFrame(() => {
    const p = frame.current.placements.pallets[pallet.id]
    const g = group.current
    if (!g) return
    g.visible = Boolean(p && p.opacity > 0.02)
    if (!p) return
    g.position.set(p.pos[0], p.pos[1], p.pos[2])
    g.rotation.y = p.heading
    g.scale.setScalar(0.7 + 0.3 * p.opacity)
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    select(pallet.id)
  }
  const wood = selected ? '#d97706' : hover ? '#c2853a' : '#a16207'

  return (
    <group ref={group} name={`pallet:${pallet.id}`}>
      <group onClick={onClick}
        onPointerOver={(e) => { e.stopPropagation(); setHovered(pallet.id); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { setHovered(null); document.body.style.cursor = '' }}>
        <Suspense fallback={<group>
        {SLATS.map((x) => (
          <mesh key={x} position={[x, 0.13, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.03, 0.8]} />
            <meshStandardMaterial color={wood} />
          </mesh>
        ))}
        {[-0.32, 0, 0.32].map((z) => (
          <mesh key={z} position={[0, 0.06, z]} castShadow>
            <boxGeometry args={[1.2, 0.1, 0.12]} />
            <meshStandardMaterial color={wood} />
          </mesh>
        ))}
        </group>}>
          <Model name="pallet" />
        </Suspense>
      </group>
      <mesh position={[0, 0.07, 0.405]}>
        <planeGeometry args={[0.5, 0.12]} />
        <meshBasicMaterial map={palletLabel(pallet.reference)} toneMapped={false} />
      </mesh>
    </group>
  )
}

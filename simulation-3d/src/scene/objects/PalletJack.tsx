/**
 * Transpalette manuel : fourches sous la palette, timon tenu par le
 * magasinier qui pousse ou tire. Visible pendant la manœuvre.
 */
import { useFrame } from '@react-three/fiber'
import { Suspense, useRef } from 'react'
import type { Group } from 'three'
import { Model } from '../assets/Model'
import { useSim } from '../simContextValue'

const RED = '#c81e1e'

function Jack({ palletId }: { palletId: string }) {
  const { frame } = useSim()
  const group = useRef<Group>(null)

  useFrame(() => {
    const g = group.current
    if (!g) return
    const f = frame.current
    const task = f.plan.tasks.find((x) => x.kind === 'pallet' && x.id === palletId && x.equipment === 'jack')
    const operator = task ? f.placements.actors[task.actor] : undefined
    const pallet = f.placements.pallets[palletId]
    g.visible = Boolean(operator?.jack && pallet)
    if (!g.visible || !operator?.jack || !pallet) return
    const [dx, dz] = operator.jack.dir
    g.position.set(pallet.pos[0], 0, pallet.pos[2])
    g.rotation.y = Math.atan2(-dz, dx)
  })

  // Repère local : +X = sens de poussée ; le timon est côté -X (vers le magasinier).
  return (
    <group ref={group} visible={false} name={`pallet-jack:${palletId}`}>
      <Suspense fallback={<group>
      {[-0.27, 0.27].map((z) => (
        <mesh key={z} position={[0.05, 0.05, z]} castShadow>
          <boxGeometry args={[1.15, 0.06, 0.16]} />
          <meshStandardMaterial color={RED} roughness={0.5} metalness={0.3} />
        </mesh>
      ))}
      <mesh position={[-0.62, 0.2, 0]} castShadow>
        <boxGeometry args={[0.22, 0.32, 0.62]} />
        <meshStandardMaterial color={RED} roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh position={[-0.62, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.07, 0.18, 12]} />
        <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[-0.62, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.12, 14]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <group position={[-0.62, 0.48, 0]} rotation={[0, 0, 0.62]}>
        <mesh position={[-0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, 0.85, 8]} />
          <meshStandardMaterial color="#1f2937" metalness={0.6} />
        </mesh>
        <mesh position={[-0.86, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.1, 0.022, 8, 16]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </group>
      </group>}>
        <Model name="jack" />
      </Suspense>
    </group>
  )
}

export function PalletJacks({ ids }: { ids: string[] }) {
  return <group>{ids.map((id) => <Jack key={id} palletId={id} />)}</group>
}

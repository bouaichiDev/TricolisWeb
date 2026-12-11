/**
 * Fantôme : contour en pointillés là où le système croit trouver un colis
 * absent physiquement (colis attendu non reçu, introuvable à l'inventaire).
 * Ce n'est jamais un objet sélectionnable comme un vrai colis.
 */
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BoxGeometry, EdgesGeometry, type Group } from 'three'
import { locPosition } from '@/sim/engine/positions'
import type { PackageState } from '@/sim/model/types'
import { useSim } from '../simContextValue'
import { BOX_SIZE } from './sizes'

export function Ghost({ pkg }: { pkg: PackageState }) {
  const { frame, select, selectedId } = useSim()
  const group = useRef<Group>(null)
  const [w, h, d] = BOX_SIZE[pkg.size]
  const edges = useMemo(() => new EdgesGeometry(new BoxGeometry(w, h, d)), [w, h, d])

  useFrame(({ clock }) => {
    const g = group.current
    if (!g || !pkg.ghost) return
    const pos = locPosition(pkg.ghost, frame.current.placements)
    g.visible = Boolean(pos)
    if (pos) g.position.set(pos[0], pos[1] + h / 2, pos[2])
    g.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.03)
  })

  return (
    <group ref={group} name={`ghost:${pkg.id}`} onClick={(e) => { e.stopPropagation(); select(pkg.id) }}>
      <lineSegments geometry={edges} onUpdate={(l) => l.computeLineDistances()}>
        <lineDashedMaterial color="#dc2626" dashSize={0.06} gapSize={0.05} />
      </lineSegments>
      <mesh>
        <boxGeometry args={[w, h, d]} />
        <meshBasicMaterial color="#fecaca" transparent opacity={selectedId === pkg.id ? 0.35 : 0.12} depthWrite={false} />
      </mesh>
    </group>
  )
}

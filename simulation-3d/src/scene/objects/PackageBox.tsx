/**
 * Colis : carton avec étiquette (référence + code-barres), bande de couleur
 * du statut, effet de scan et mise en évidence. Sa position est lue à chaque
 * image dans les placements interpolés — il ne peut donc être qu'à un endroit.
 */
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group, Mesh, MeshStandardMaterial } from 'three'
import { PHASES, TONE_COLORS } from '@/sim/model/phases'
import type { PackageState } from '@/sim/model/types'
import { packageLabel } from '../textures'
import { useSim } from '../simContextValue'
import { ScanRing } from './ScanRing'
import { BOX_SIZE } from './sizes'


export function PackageBox({ pkg, scanned, flagged }: { pkg: PackageState; scanned: boolean; flagged: boolean }) {
  const { frame, selectedId, select, hoveredId, hover: setHovered } = useSim()
  const group = useRef<Group>(null)
  const body = useRef<Mesh>(null)
  const hover = hoveredId === pkg.id
  const [w, h, d] = BOX_SIZE[pkg.size]
  const selected = selectedId === pkg.id
  const tone = TONE_COLORS[PHASES[pkg.phase].tone]
  const labelKind = pkg.provisional ? 'provisional' : pkg.label === 'external' ? 'external' : 'tricolis'
  const labelText = pkg.label === 'external' ? pkg.externalLabel ?? '?' : pkg.reference
  const showLabel = pkg.label !== 'none'

  useFrame(({ clock }) => {
    const p = frame.current.placements.packages[pkg.id]
    const g = group.current
    if (!g) return
    g.visible = Boolean(p && p.opacity > 0.02)
    if (!p) return
    g.position.set(p.pos[0], p.pos[1] + h / 2, p.pos[2])
    g.rotation.y = p.heading + (pkg.damaged ? 0.12 : 0)
    g.scale.setScalar(0.6 + 0.4 * p.opacity)
    const mat = body.current?.material as MeshStandardMaterial | undefined
    if (mat) {
      const pulse = flagged ? 0.35 + 0.35 * Math.sin(clock.elapsedTime * 5) : 0
      mat.emissiveIntensity = selected ? 0.55 : hover ? 0.35 : pulse
      mat.opacity = p.opacity
      mat.transparent = p.opacity < 1
    }
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    select(pkg.id)
  }

  return (
    <group ref={group} name={`package:${pkg.id}`}>
      <mesh
        ref={body} castShadow onClick={onClick}
        onPointerOver={(e) => { e.stopPropagation(); setHovered(pkg.id); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { setHovered(null); document.body.style.cursor = '' }}
        scale={[1, pkg.damaged ? 0.88 : 1, 1]}
      >
        <boxGeometry args={[w, h, d, 2, 2, 2]} />
        <meshStandardMaterial color={pkg.damaged ? '#9a6b3f' : '#c8a477'} roughness={0.85} emissive={selected ? '#60a5fa' : '#f59e0b'} emissiveIntensity={0} />
      </mesh>
      <mesh position={[0, h / 2 + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.08, d + 0.004]} />
        <meshStandardMaterial color="#b98e5a" roughness={0.4} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, h / 2 - 0.06, s * (d / 2 + 0.002)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[0.08, 0.12]} />
          <meshStandardMaterial color="#b98e5a" roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, -h / 2 + 0.04, 0]}>
        <boxGeometry args={[w + 0.012, 0.05, d + 0.012]} />
        <meshStandardMaterial color={tone} roughness={0.5} />
      </mesh>
      {showLabel && (
        <>
          <mesh position={[0, h / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w * 0.86, w * 0.54]} />
            <meshBasicMaterial map={packageLabel(labelText, labelKind)} toneMapped={false} />
          </mesh>
          <mesh position={[0, h * 0.18, d / 2 + 0.002]}>
            <planeGeometry args={[w * 0.7, w * 0.44]} />
            <meshBasicMaterial map={packageLabel(labelText, labelKind)} toneMapped={false} />
          </mesh>
        </>
      )}
      {pkg.damaged && (
        <mesh position={[w / 2 + 0.003, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[d * 0.6, h * 0.5]} />
          <meshBasicMaterial color="#dc2626" />
        </mesh>
      )}
      {scanned && <ScanRing id={pkg.id} size={Math.max(w, d)} height={h} />}
    </group>
  )
}

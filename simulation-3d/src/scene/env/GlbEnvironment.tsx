/**
 * Décor en modèles GLB (Quaternius, Kenney, J-Toastie… voir docs/ASSETS.md) :
 * arbres, haies, buissons, clôtures, lampadaires, cônes et barrières,
 * étagères de l'expéditeur, chariot élévateur stationné à sa borne.
 * `density` réduit le décor secondaire aux niveaux graphiques bas.
 */
import { Color, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { Model } from '../assets/Model'
import { useFittedModel } from '../assets/useFittedModel'

type P = [number, number, number]

const TREES: Array<[number, number, number]> = [
  [-46, -14, 1.1], [-24, 9, 1], [-20, -16, 1.2], [-16, -27, 1], [18, -12, 1], [20, -21, 1.15],
  [41, -18, 1.25], [44, -6, 1], [34, 18, 1.1], [12, 14, 1], [-8, 16, 1.1], [44, 24, 1.2], [-30, 22, 1.05], [2, 24, 1.1],
]
const LAMPS: number[] = [-40, -26, -12, 16, 30, 42]
const BUSHES: P[] = [[-27.5, 0, -8.6], [-41, 0, -8.6], [-11.8, 0, -7.2], [15.8, 0, -7.2], [29.6, 0, -9.2], [38.4, 0, -9.2], [17.2, 0, 8.2], [30.8, 0, 8.2]]

function lampTint(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[]) {
      if (m.name === 'Light') { m.emissive = new Color('#fff1c1'); m.emissiveIntensity = 1.3 }
    }
  })
}

function Lamp({ x }: { x: number }) {
  const { root } = useFittedModel('streetLight', lampTint)
  return <primitive object={root} position={[x, 0, -3.1]} />
}

function Fence({ from, to, kind = 'metalFence' }: { from: [number, number]; to: [number, number]; kind?: 'metalFence' | 'fence' }) {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1])
  const panel = kind === 'metalFence' ? 3.5 : 5.8
  const n = Math.max(1, Math.round(len / panel))
  const yaw = -Math.atan2(to[1] - from[1], to[0] - from[0])
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const k = (i + 0.5) / n
        return <Model key={i} name={kind} position={[from[0] + (to[0] - from[0]) * k, 0, from[1] + (to[1] - from[1]) * k]} rotation={yaw} scale={len / n / panel} />
      })}
    </group>
  )
}

export function GlbEnvironment({ density = 1 }: { density?: number }) {
  const keep = <T,>(list: T[]) => list.filter((_, i) => (i * 0.618) % 1 < density + 0.001)
  return (
    <group>
      {keep(TREES).map(([x, z, s], i) => <Model key={`t${i}`} name="tree" position={[x, 0, z]} rotation={i * 1.3} scale={s} />)}
      {keep(BUSHES).map((p, i) => <Model key={`b${i}`} name="bush" position={p} rotation={i} />)}
      {LAMPS.map((x) => <Lamp key={x} x={x} />)}
      <Fence from={[-12.5, -25]} to={[16.5, -25]} />
      <Fence from={[-12.5, -25]} to={[-12.5, -8.5]} />
      <Fence from={[31.5, 8]} to={[31.5, 22.5]} />
      <Fence from={[17, 22.5]} to={[31.5, 22.5]} />
      <Fence from={[29, -7.6]} to={[32, -7.6]} kind="fence" />
      <Fence from={[36, -7.6]} to={[39.5, -7.6]} kind="fence" />
      {[[-6.6, -6.4], [-1.4, -6.4], [6.9, -6.4], [12.1, -6.4]].map(([x, z]) => (
        <Model key={`c${x}`} name="cone" position={[x, 0, z]} />
      ))}
      {density > 0.5 && <Model name="barrier" position={[19, 0, -5.4]} rotation={Math.PI / 2} />}
      {[-39.5, -30.5].map((x) => <Model key={`s${x}`} name="shelfTall" position={[x, 0, -20.1]} />)}
      <Model name="shelves" position={[-41.1, 0, -15]} rotation={0} />
      <Model name="boxes" position={[-30.4, 0, -15.6]} rotation={Math.PI / 2} />
      {density > 0.5 && <Model name="boxes" position={[-40.4, 0, -11.6]} />}
      <Model name="forklift" position={[-4.4, 0, -22.6]} rotation={Math.PI / 2} />
      <Model name="conveyor" position={[-9.6, 0, -14.4]} rotation={Math.PI / 2} />
    </group>
  )
}

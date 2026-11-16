/**
 * Scène 3D : décor statique (mémoïsé) + objets dynamiques de l'étape.
 */
import { Canvas } from '@react-three/fiber'
import { memo } from 'react'
import type { PlaybackStore } from '@/sim/engine/store'
import type { Timeline } from '@/sim/engine/timeline'
import type { CameraPreset, World } from '@/sim/model/types'
import { CameraRig } from './CameraRig'
import { DebugBridge } from './DebugBridge'
import { Decor } from './env/Decor'
import { DepotA, DepotB } from './env/Depots'
import { Ground } from './env/Ground'
import { Racks } from './env/Racks'
import { CustomerHouse, ShipperSite } from './env/Sites'
import { Zones } from './env/Zones'
import { SimObjects } from './SimObjects'
import { LabelProjector } from './labels/LabelProjector'
import type { LabelRegistry } from './labels/registry'
import { SimProvider } from './SimContext'

const StaticWorld = memo(function StaticWorld() {
  return (
    <group>
      <Ground />
      <ShipperSite />
      <DepotA />
      <DepotB />
      <CustomerHouse />
      <Racks />
      <Zones />
      <Decor />
    </group>
  )
})

interface Props {
  timeline: Timeline
  store: PlaybackStore
  before: World
  after: World
  preset: CameraPreset
  autoCamera: boolean
  resetKey: number
  selectedId: string | null
  select: (id: string | null) => void
  hoveredId: string | null
  hover: (id: string | null) => void
  labels: LabelRegistry
  follow: string | null
}

export function SceneCanvas({ timeline, store, before, after, preset, autoCamera, resetKey, selectedId, select, hoveredId, hover, labels, follow }: Props) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [34, 46, 44], fov: 40, near: 0.5, far: 400 }}
      onPointerMissed={() => select(null)}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      data-testid="scene-canvas"
    >
      <color attach="background" args={['#dbe7f3']} />
      <fog attach="fog" args={['#dbe7f3', 90, 190]} />
      <hemisphereLight args={['#f8fafc', '#94a3b8', 1.1]} />
      <directionalLight
        position={[30, 45, 25]}
        intensity={1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-60}
        shadow-camera-right={60}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
        shadow-bias={-0.0004}
      />
      <SimProvider timeline={timeline} store={store} selectedId={selectedId} select={select} hoveredId={hoveredId} hover={hover}>
        <StaticWorld />
        <SimObjects before={before} after={after} />
        <LabelProjector registry={labels} />
        <DebugBridge />
        <CameraRig preset={preset} auto={autoCamera} resetKey={resetKey} follow={follow} />
      </SimProvider>
    </Canvas>
  )
}

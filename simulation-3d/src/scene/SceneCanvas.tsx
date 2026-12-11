/**
 * Scène 3D : décor statique (mémoïsé), objets dynamiques de l'étape,
 * éclairage, post-traitement et caméra, selon le niveau graphique choisi.
 */
import { Canvas } from '@react-three/fiber'
import { memo, Suspense } from 'react'
import { ACESFilmicToneMapping, NoToneMapping } from 'three'
import { QUALITY, type CameraMode, type Quality } from '@/app/viewSettings'
import type { PlaybackStore } from '@/sim/engine/store'
import type { Timeline } from '@/sim/engine/timeline'
import type { CameraPreset, World } from '@/sim/model/types'
import { CameraRig } from './CameraRig'
import { DebugBridge } from './DebugBridge'
import { Effects } from './Effects'
import { Decor } from './env/Decor'
import { DepotA, DepotB } from './env/Depots'
import { Equipment } from './env/Equipment'
import { GlbEnvironment } from './env/GlbEnvironment'
import { House } from './env/House'
import { Ground } from './env/Ground'
import { Racks } from './env/Racks'
import { CustomerHouse, ShipperSite } from './env/Sites'
import { Zones } from './env/Zones'
import { Lighting } from './Lighting'
import { LabelProjector } from './labels/LabelProjector'
import type { LabelRegistry } from './labels/registry'
import { SimObjects } from './SimObjects'
import { SimProvider } from './SimContext'

const StaticWorld = memo(function StaticWorld({ decor }: { decor: number }) {
  return (
    <group>
      <Ground />
      <ShipperSite />
      <DepotA />
      <DepotB />
      <Suspense fallback={<CustomerHouse />}><House /></Suspense>
      <Racks />
      <Zones />
      <Equipment density={decor} />
      <Suspense fallback={<Decor density={decor} />}><GlbEnvironment density={decor} /></Suspense>
    </group>
  )
})

interface Props {
  timeline: Timeline
  store: PlaybackStore
  before: World
  after: World
  preset: CameraPreset
  cameraMode: CameraMode
  quality: Quality
  resetKey: number
  selectedId: string | null
  select: (id: string | null) => void
  hoveredId: string | null
  hover: (id: string | null) => void
  labels: LabelRegistry
  follow: string | null
}

export function SceneCanvas(props: Props) {
  const { timeline, store, before, after, preset, cameraMode, quality, resetKey, selectedId, select, hoveredId, hover, labels, follow } = props
  const q = QUALITY[quality]
  const post = q.bloom || q.ambientOcclusion
  return (
    <Canvas
      key={quality}
      shadows={q.shadows}
      dpr={q.dpr}
      camera={{ position: [34, 46, 44], fov: 38, near: 0.05, far: 900 }}
      onPointerMissed={() => select(null)}
      gl={{ antialias: q.antialias && !post, preserveDrawingBuffer: true, toneMapping: post ? NoToneMapping : ACESFilmicToneMapping }}
      data-testid="scene-canvas"
    >
      <Lighting quality={q} />
      <SimProvider timeline={timeline} store={store} selectedId={selectedId} select={select} hoveredId={hoveredId} hover={hover}>
        <StaticWorld decor={q.decor} />
        <SimObjects before={before} after={after} />
        <LabelProjector registry={labels} />
        <DebugBridge />
        <CameraRig preset={preset} mode={cameraMode} resetKey={resetKey} follow={follow} selectedId={selectedId} />
      </SimProvider>
      <Effects quality={q} />
    </Canvas>
  )
}

/**
 * Labo d'assets (`#/lab`) : contrôle visuel de la normalisation des modèles
 * (orientation avant = flèche rouge +X, échelle comparée à un repère de
 * 1,80 m, pose au sol). Outil de vérification, sans lien avec les scénarios.
 */
import { Grid, OrbitControls, useGLTF } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Suspense, useMemo } from 'react'
import { CHARACTERS, MODELS, type ModelKey } from '@/scene/assets/catalog'
import { fitModel } from '@/scene/assets/fit'
import { Model } from '@/scene/assets/Model'

const FILTER = location.hash.split('/')[2]?.split(',').filter(Boolean) ?? []
const SHOW_CHARS = FILTER.includes('characters')
const KEYS = (Object.keys(MODELS) as ModelKey[]).filter((k) => !FILTER.length || FILTER.includes(k))
const COLS = 4
const SPACING = 7
const at = (i: number): [number, number, number] => [(i % COLS) * SPACING, 0, Math.floor(i / COLS) * SPACING]
const center: [number, number, number] = SHOW_CHARS && !KEYS.length ? [5, 1, 0] : [Math.min(KEYS.length, COLS) * SPACING / 2 - 3, 0, Math.floor((KEYS.length - 1) / COLS) * SPACING / 2]

function Marker() {
  return (
    <group>
      <mesh position={[0, 0.9, -1.6]}><boxGeometry args={[0.08, 1.8, 0.08]} /><meshStandardMaterial color="#2563eb" /></mesh>
      <mesh position={[1.5, 0.02, -1.6]}><boxGeometry args={[3, 0.04, 0.06]} /><meshBasicMaterial color="#ef4444" /></mesh>
    </group>
  )
}

function Character({ url, position }: { url: string; position: [number, number, number] }) {
  const gltf = useGLTF(url, false)
  const root = useMemo(() => fitModel(gltf.scene, { size: { axis: 'y', value: 1.78 } }, true).root, [gltf.scene])
  return <primitive object={root} position={position} />
}

export function AssetLab() {
  return (
    <div className="h-full w-full bg-slate-200">
      <div className="absolute left-3 top-3 z-10 max-w-md rounded-lg bg-white/90 p-3 text-[12px] shadow">
        <b>Labo d’assets</b> — ordre (lignes de {COLS}) : {KEYS.join(', ')} ; puis personnages : {Object.keys(CHARACTERS).join(', ')}.
      </div>
      <Canvas shadows camera={{ position: [center[0] + 6, 7, center[2] + 13], fov: 45 }}>
        <color attach="background" args={['#e2e8f0']} />
        <hemisphereLight args={['#ffffff', '#94a3b8', 1.2]} />
        <directionalLight position={[20, 30, 15]} intensity={2} castShadow />
        <Grid args={[120, 120]} cellSize={1} sectionSize={9} infiniteGrid fadeDistance={150} />
        <Suspense fallback={null}>
          {(FILTER.length && !KEYS.length ? [] : KEYS).map((k, i) => (
            <group key={k} position={at(i)} name={`lab:${k}`}>
              <Marker />
              <Model name={k} />
            </group>
          ))}
          {(SHOW_CHARS || !FILTER.length) && Object.values(CHARACTERS).map((u, i) => <Character key={u} url={u} position={[i * 1.6, 0, SHOW_CHARS ? 0 : 40]} />)}
        </Suspense>
        <OrbitControls target={center} makeDefault />
      </Canvas>
    </div>
  )
}

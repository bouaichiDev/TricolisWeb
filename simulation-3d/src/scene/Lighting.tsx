/**
 * Éclairage naturel : ciel physique, soleil à ombres douces, lumière
 * d'environnement générée localement (Lightformers, aucun fichier HDR
 * distant) pour des reflets crédibles sur les matériaux PBR.
 */
import { Environment, Lightformer, Sky, SoftShadows } from '@react-three/drei'
import type { QualityPreset } from '@/app/viewSettings'

const SUN: [number, number, number] = [38, 52, 26]

export function Lighting({ quality }: { quality: QualityPreset }) {
  return (
    <>
      <Sky distance={4500} sunPosition={SUN} turbidity={5} rayleigh={1.4} mieCoefficient={0.004} mieDirectionalG={0.85} />
      <fog attach="fog" args={['#cfdbe6', 110, 260]} />
      <hemisphereLight args={['#eaf2ff', '#7d8a72', 0.55]} />
      <directionalLight
        position={SUN}
        intensity={2.6}
        color="#fff4e2"
        castShadow={quality.shadows}
        shadow-mapSize={[quality.shadowMap, quality.shadowMap]}
        shadow-camera-left={-62}
        shadow-camera-right={62}
        shadow-camera-top={48}
        shadow-camera-bottom={-48}
        shadow-camera-near={1}
        shadow-camera-far={180}
        shadow-bias={-0.0003}
        shadow-normalBias={0.03}
      />
      {quality.softShadows && <SoftShadows size={18} samples={quality.ambientOcclusion ? 12 : 8} focus={0.6} />}
      <Environment resolution={quality.ambientOcclusion ? 256 : 128} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[0, 12, -10]} scale={[30, 8, 1]} />
        <Lightformer form="rect" intensity={1.1} color="#dbeafe" position={[-20, 6, 10]} rotation={[0, Math.PI / 2, 0]} scale={[20, 6, 1]} />
        <Lightformer form="circle" intensity={3} color="#fff1d6" position={[20, 18, 12]} scale={6} />
        <Lightformer form="rect" intensity={0.6} color="#a3b18a" position={[0, -4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[40, 40, 1]} />
      </Environment>
    </>
  )
}

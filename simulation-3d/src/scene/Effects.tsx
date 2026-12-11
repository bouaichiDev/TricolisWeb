/**
 * Post-traitement selon le niveau graphique : occlusion ambiante (N8AO),
 * halo léger sur les éléments lumineux, vignettage, tone mapping ACES.
 */
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import type { QualityPreset } from '@/app/viewSettings'

export function Effects({ quality }: { quality: QualityPreset }) {
  if (!quality.bloom && !quality.ambientOcclusion) return null
  return (
    <EffectComposer multisampling={quality.ambientOcclusion ? 0 : 4} enableNormalPass={false}>
      {quality.ambientOcclusion ? <N8AO aoRadius={1.4} intensity={2.2} distanceFalloff={0.8} quality="medium" halfRes /> : <></>}
      <Bloom intensity={0.35} luminanceThreshold={0.92} luminanceSmoothing={0.2} mipmapBlur />
      <Vignette offset={0.32} darkness={0.42} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      {quality.ambientOcclusion ? <SMAA /> : <></>}
    </EffectComposer>
  )
}

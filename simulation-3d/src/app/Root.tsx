import { lazy, Suspense } from 'react'
import { App } from './App'

/** `#/lab` ouvre le labo de contrôle des assets 3D (chargé à la demande). */
const AssetLab = lazy(() => import('@/lab/AssetLab').then((m) => ({ default: m.AssetLab })))

export function Root() {
  if (location.hash.startsWith('#/lab')) return <Suspense fallback={null}><AssetLab /></Suspense>
  return <App />
}

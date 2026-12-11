/**
 * Objets dynamiques de l'étape courante. La liste des objets est l'union des
 * états avant/après : un colis qui apparaît ou disparaît pendant l'étape est
 * rendu le temps de son animation (fondu), puis retiré.
 */
import { useMemo } from 'react'
import type { World } from '@/sim/model/types'
import { Actors } from './objects/Actors'
import { Ghost } from './objects/Ghost'
import { PackageBox } from './objects/PackageBox'
import { Pallet } from './objects/Pallet'
import { Forklifts } from './objects/Forklift'
import { PalletJacks } from './objects/PalletJack'
import { Vehicle } from './objects/vehicle/Vehicle'

export function SimObjects({ before, after }: { before: World; after: World }) {
  const flagged = useMemo(() => new Set(after.highlights), [after])
  const scanned = useMemo(() => new Set(after.scans), [after])

  const packages = useMemo(() => {
    const ids = new Set([...Object.keys(before.packages), ...Object.keys(after.packages)])
    return [...ids].map((id) => after.packages[id] ?? before.packages[id])
  }, [before, after])

  const pallets = useMemo(() => {
    const ids = new Set([...Object.keys(before.pallets), ...Object.keys(after.pallets)])
    return [...ids].map((id) => after.pallets[id] ?? before.pallets[id])
  }, [before, after])

  return (
    <group>
      {Object.keys(after.vehicles).map((id) => <Vehicle key={id} id={id} />)}
      {pallets.map((p) => <Pallet key={p.id} pallet={p} />)}
      {packages.map((p) => (
        <PackageBox key={p.id} pkg={p} scanned={scanned.has(p.id)} flagged={flagged.has(p.id)} />
      ))}
      {packages.filter((p) => p.ghost && p.loc.kind === 'none').map((p) => <Ghost key={`ghost:${p.id}`} pkg={p} />)}
      <Forklifts ids={pallets.map((p) => p.id)} />
      <PalletJacks ids={pallets.map((p) => p.id)} />
      <Actors />
    </group>
  )
}

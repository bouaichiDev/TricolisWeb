/**
 * Panneau droit : fiche de l'objet sélectionné (dans la scène ou dans les
 * listes ci-dessous), puis objets de la scène et documents du scénario.
 */
import { Boxes, FileText, MousePointerClick, Package, Truck } from 'lucide-react'
import type { Simulation } from '@/app/useSimulation'
import { RECORD_TYPE_LABELS } from '@/sim/engine/describe'
import { PHASES, TONE_COLORS } from '@/sim/model/phases'
import { SectionTitle } from '../common'
import { cn } from '../cn'
import { PackageInfo } from './PackageInfo'
import { PalletInfo, RecordInfo, VehicleInfo } from './OtherInfo'

function Chip({ active, onClick, children, color, testId }: { active: boolean; onClick: () => void; children: React.ReactNode; color?: string; testId?: string }) {
  return (
    <button
      type="button" onClick={onClick} data-testid={testId}
      className={cn('inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11.5px] font-medium transition', active ? 'border-brand bg-blue-50 text-navy-700' : 'border-line bg-white text-slate-700 hover:bg-slate-50')}
    >
      {color && <span className="size-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  )
}

export function Inspector({ sim }: { sim: Simulation }) {
  const w = sim.after
  const id = sim.selectedId
  const physical = Object.values(w.packages).filter((p) => p.loc.kind !== 'none' || p.ghost)
  const gone = Object.values(w.packages).filter((p) => p.loc.kind === 'none' && !p.ghost)
  const pallets = Object.values(w.pallets).filter((p) => p.status === 'active')
  const records = Object.values(w.records)

  let body: React.ReactNode
  if (id && w.packages[id]) body = <PackageInfo pkg={w.packages[id]} world={w} onSelect={sim.select} />
  else if (id && w.pallets[id]) body = <PalletInfo pallet={w.pallets[id]} world={w} onSelect={sim.select} />
  else if (id && w.vehicles[id]) body = <VehicleInfo id={id} world={w} onSelect={sim.select} />
  else if (id && w.records[id]) body = <RecordInfo record={w.records[id]} world={w} />
  else body = (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-line p-4 text-[13px] text-muted">
      <MousePointerClick className="size-5 shrink-0" />
      Cliquez sur un colis, une palette ou un véhicule dans la scène, ou choisissez un objet ci-dessous.
    </div>
  )

  return (
    <div className="p-4" data-testid="inspector">
      <div className="mb-4">{body}</div>
      <section className="border-t border-line pt-3">
        <SectionTitle>Objets de la scène</SectionTitle>
        <div className="flex flex-wrap gap-1.5">
          {physical.map((p) => (
            <Chip key={p.id} active={id === p.id} onClick={() => sim.select(p.id)} color={TONE_COLORS[PHASES[p.phase].tone]} testId={`pick-${p.id}`}>
              <Package className="size-3" />{p.reference}
            </Chip>
          ))}
          {pallets.map((p) => (
            <Chip key={p.id} active={id === p.id} onClick={() => sim.select(p.id)} testId={`pick-${p.id}`}><Boxes className="size-3" />{p.reference}</Chip>
          ))}
          {Object.keys(w.vehicles).map((v) => (
            <Chip key={v} active={id === v} onClick={() => sim.select(v)} testId={`pick-${v}`}><Truck className="size-3" />{v}</Chip>
          ))}
        </div>
        {gone.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted">Hors site :</span>
            {gone.map((p) => (
              <Chip key={p.id} active={id === p.id} onClick={() => sim.select(p.id)} testId={`pick-${p.id}`}>{p.reference}</Chip>
            ))}
          </div>
        )}
      </section>
      <section className="mt-4 border-t border-line pt-3">
        <SectionTitle>Documents ({records.length})</SectionTitle>
        <ul className="space-y-1">
          {records.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => sim.select(r.id)}
                className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-slate-50', id === r.id && 'bg-blue-50')}>
                <FileText className="size-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate"><span className="text-muted">{RECORD_TYPE_LABELS[r.type]} · </span>{r.reference}</span>
                <code className="shrink-0 font-mono text-[10.5px] text-slate-500">{r.status}</code>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/**
 * Récapitulatif de fin de scénario : chiffres clés, état final des colis et
 * timeline complète du colis suivi.
 */
import { CheckCircle2, RotateCcw, X } from 'lucide-react'
import type { Simulation } from '@/app/useSimulation'
import { describeLoc } from '@/sim/engine/describe'
import { History } from './inspector/History'
import { PhaseBadge } from './common'

export function Recap({ sim, onClose, onReplay }: { sim: Simulation; onClose: () => void; onReplay: () => void }) {
  const last = sim.timeline.frames.at(-1)!
  const focus = last.packages[sim.scenario.focus]
  const packages = Object.values(last.packages)
  const events = last.events.filter((e) => e.step >= 0)
  const focusEvents = last.events.filter((e) => e.entities.includes(focus.id) || (focus.orderId && e.entities.includes(focus.orderId)))
  const stats = [
    ['Étapes', sim.scenario.steps.length],
    ['Événements', events.length],
    ['Colis', packages.length],
    ['Documents', Object.keys(last.records).length],
  ] as const

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-950/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="recap-title" data-testid="recap">
      <div className="scroll-thin flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-line p-5">
          <CheckCircle2 className="mt-0.5 size-7 shrink-0 text-green-600" />
          <div className="flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Récapitulatif du scénario</div>
            <h2 id="recap-title" className="text-lg font-bold text-ink">{sim.scenario.title}</h2>
            <p className="mt-1 text-[13px] text-muted">{sim.scenario.description}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer le récapitulatif" className="rounded-lg p-1.5 text-muted hover:bg-slate-100"><X className="size-5" /></button>
        </header>
        <div className="scroll-thin grid min-h-0 gap-5 overflow-y-auto p-5 md:grid-cols-[1fr_1fr]">
          <div>
            <div className="grid grid-cols-4 gap-2">
              {stats.map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-2.5 text-center">
                  <div className="text-xl font-bold tabular-nums text-navy-700">{value}</div>
                  <div className="text-[11px] text-muted">{label}</div>
                </div>
              ))}
            </div>
            <h3 className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-wider text-muted">État final des colis</h3>
            <ul className="space-y-1.5">
              {packages.map((p) => (
                <li key={p.id} className="rounded-lg border border-line p-2 text-[12px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{p.reference}</span>
                    <PhaseBadge phase={p.phase} />
                  </div>
                  <div className="mt-0.5 text-muted">{describeLoc(last, p.loc)}</div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted">Timeline complète · {focus.reference}</h3>
            <History events={focusEvents} title="Tous les événements" />
          </div>
        </div>
        <footer className="flex justify-end gap-2 border-t border-line p-4">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-100">Fermer</button>
          <button type="button" onClick={onReplay} className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-[13px] font-semibold text-white hover:bg-blue-700">
            <RotateCcw className="size-4" /> Rejouer
          </button>
        </footer>
      </div>
    </div>
  )
}

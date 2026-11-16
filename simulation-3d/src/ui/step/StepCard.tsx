/**
 * Narration de l'étape : qui agit, quand, ce qui se passe, document associé
 * et liste des changements (statuts, localisations, documents).
 */
import { ChevronDown, ChevronUp, Clock3, UserRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Simulation } from '@/app/useSimulation'
import { diffWorlds } from '@/sim/engine/diff'
import { cn } from '../cn'
import { ChangesList } from './ChangesList'
import { StepPanelView } from './panels/StepPanelView'

export function StepCard({ sim }: { sim: Simulation }) {
  const [collapsed, setCollapsed] = useState(false)
  const { step, index, scenario } = sim
  const changes = useMemo(() => diffWorlds(sim.before, sim.after), [sim.before, sim.after])

  return (
    <section
      aria-label="Étape en cours" data-testid="step-card"
      className="scroll-thin absolute left-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-[min(360px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/92 shadow-xl backdrop-blur"
    >
      <header className="flex items-start gap-3 border-b border-line/70 px-4 py-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-navy-900 text-[13px] font-bold text-white">{index + 1}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Étape {index + 1} / {scenario.steps.length}
          </div>
          <h2 className="text-[15px] font-bold leading-snug text-ink" data-testid="step-title">{step.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
            <span className="inline-flex items-center gap-1 font-medium text-navy-700"><UserRound className="size-3.5" />{step.actor}</span>
            <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" />{step.clock}</span>
          </div>
        </div>
        <button
          type="button" onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Déplier la narration' : 'Replier la narration'}
          className="rounded-lg p-1.5 text-muted hover:bg-slate-100"
        >
          {collapsed ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
        </button>
      </header>
      <div className={cn('scroll-thin min-h-0 overflow-y-auto px-4 py-3', collapsed && 'hidden')}>
        <p className="text-[13px] leading-relaxed text-slate-700">{step.summary}</p>
        {step.panel && <div className="mt-3"><StepPanelView panel={step.panel} sim={sim} /></div>}
        <ChangesList changes={changes} onSelect={sim.select} />
      </div>
    </section>
  )
}

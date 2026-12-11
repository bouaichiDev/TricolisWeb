/**
 * Piste des étapes : un segment par étape, proportionnel à sa durée.
 */
import type { Simulation } from '@/app/useSimulation'
import { usePlayback } from '@/sim/engine/store'
import { cn } from '../cn'

export function StepTrack({ sim }: { sim: Simulation }) {
  const { store, timeline, scenario, index } = sim
  const progress = usePlayback(store, (s) => Math.round(s.progress * 100) / 100)
  const total = timeline.durations.reduce((a, b) => a + b, 0)

  return (
    <ol className="mt-2 flex gap-[3px]" aria-label="Étapes du scénario">
      {scenario.steps.map((step, i) => {
        const fill = i < index ? 1 : i === index ? progress : 0
        const current = i === index
        return (
          <li key={step.id} className="min-w-[22px]" style={{ flexGrow: current ? timeline.durations[i] + total * 0.12 : timeline.durations[i], flexBasis: 0 }}>
            <button
              type="button"
              data-testid={`step-${i}`}
              aria-current={current ? 'step' : undefined}
              aria-label={`Étape ${i + 1} : ${step.title}`}
              title={`${i + 1}. ${step.title} — ${step.actor} · ${step.clock}`}
              onClick={() => store.dispatch({ type: 'goto', index: i })}
              className="group block w-full text-left"
            >
              <span className={cn('relative block h-2 overflow-hidden rounded-full transition', current ? 'bg-blue-100 ring-2 ring-brand/40' : 'bg-slate-200 group-hover:bg-slate-300')}>
                <span className={cn('absolute inset-y-0 left-0 rounded-full', i < index ? 'bg-navy-700' : 'bg-brand')} style={{ width: `${fill * 100}%` }} />
              </span>
              <span className={cn('mt-1 block truncate text-[11.5px] leading-tight max-md:hidden', current ? 'font-bold text-navy-700' : 'text-slate-400 group-hover:text-slate-700')}>
                {current || scenario.steps.length <= 10 ? `${i + 1}. ${step.title}` : i + 1}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

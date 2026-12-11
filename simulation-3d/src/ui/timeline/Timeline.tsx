/**
 * Barre inférieure : commandes de lecture, vitesse, progression et étapes
 * cliquables (un clic place la simulation sur l'état de l'étape).
 */
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import type { Simulation } from '@/app/useSimulation'
import { overallProgress, type Speed } from '@/sim/engine/playback'
import { usePlayback } from '@/sim/engine/store'
import { cn } from '../cn'
import { StepTrack } from './StepTrack'

const SPEEDS: Speed[] = [1, 2, 4]

function Ctrl({ label, onClick, children, primary, testId }: { label: string; onClick: () => void; children: React.ReactNode; primary?: boolean; testId: string }) {
  return (
    <button
      type="button" onClick={onClick} title={label} aria-label={label} data-testid={testId}
      className={cn('grid place-items-center rounded-full transition', primary ? 'size-11 bg-brand text-white shadow-md hover:bg-blue-700' : 'size-9 text-slate-600 hover:bg-slate-100')}
    >
      {children}
    </button>
  )
}

export function Timeline({ sim }: { sim: Simulation }) {
  const { store, timeline, scenario, index } = sim
  const mode = usePlayback(store, (s) => s.mode)
  const speed = usePlayback(store, (s) => s.speed)
  const overall = usePlayback(store, (s) => Math.round(overallProgress(s, timeline.durations) * 1000) / 10)
  const playing = mode === 'playing'

  return (
    <footer className="border-t border-line bg-surface px-3 pb-3 pt-2 shadow-[0_-4px_16px_rgb(15_23_42/0.05)]" aria-label="Timeline">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1">
          <Ctrl label="Recommencer" testId="ctl-restart" onClick={() => store.dispatch({ type: 'restart' })}><RotateCcw className="size-4" /></Ctrl>
          <Ctrl label="Étape précédente" testId="ctl-prev" onClick={() => store.dispatch({ type: 'prev' })}><SkipBack className="size-4" /></Ctrl>
          <Ctrl label={playing ? 'Pause' : 'Lecture'} testId="ctl-play" primary onClick={() => store.dispatch({ type: 'toggle' })}>
            {playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
          </Ctrl>
          <Ctrl label="Étape suivante" testId="ctl-next" onClick={() => store.dispatch({ type: 'next' })}><SkipForward className="size-4" /></Ctrl>
        </div>
        <div role="radiogroup" aria-label="Vitesse" className="flex rounded-lg bg-slate-100 p-0.5">
          {SPEEDS.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={speed === s} data-testid={`speed-${s}`}
              onClick={() => store.dispatch({ type: 'speed', speed: s })}
              className={cn('rounded-md px-2.5 py-1 text-[12px] font-bold transition', speed === s ? 'bg-white text-navy-700 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
              ×{s}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1 text-[12.5px]">
          <span className="font-semibold text-ink" data-testid="timeline-position">Étape {index + 1} / {scenario.steps.length}</span>
          <span className="text-muted"> · {scenario.steps[index].title}</span>
        </div>
        <div className="text-[12px] tabular-nums text-muted" data-testid="timeline-overall">
          {overall.toFixed(0)} % · <span data-testid="playback-mode">{playing ? 'lecture' : mode === 'stepping' ? 'étape' : 'pause'}</span>
        </div>
      </div>
      <StepTrack sim={sim} />
    </footer>
  )
}

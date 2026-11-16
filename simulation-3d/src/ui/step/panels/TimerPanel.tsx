/**
 * Chronomètre de prestation : avance avec l'animation de l'étape, entre
 * l'heure de début et l'heure de fin de l'exécution simulée.
 */
import { Timer } from 'lucide-react'
import { usePlayback, type PlaybackStore } from '@/sim/engine/store'
import type { RecordState } from '@/sim/model/types'
import { StatusCode } from '../../common'
import { formatElapsed, minutes } from './time'

export function TimerPanel({ from, to, store, record }: { from: string; to: string; store: PlaybackStore; record?: RecordState }) {
  const progress = usePlayback(store, (s) => Math.round(s.progress * 200) / 200)
  const span = minutes(to) - minutes(from)
  // Exécution terminée : le chronomètre est figé sur la durée réelle.
  const elapsed = record?.status === 'ended' ? span : span * progress
  const running = record?.status === 'started'
  return (
    <div className="flex items-center gap-4 rounded-xl border border-violet-200 bg-violet-50/70 p-3" data-testid="timer-panel">
      <div className="grid size-12 place-items-center rounded-full bg-violet-600 text-white shadow">
        <Timer className="size-6" />
      </div>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-700">Chronomètre de prestation</div>
        <div className="font-mono text-2xl font-bold tabular-nums text-ink" data-testid="timer-value">{formatElapsed(elapsed)}</div>
        <div className="text-[12px] text-muted">
          Début {from}{span > 0 ? ` · fin ${to}` : ''} · {record ? <StatusCode code={record.status} /> : null}
          {running && <span className="ml-1.5 inline-block size-2 animate-pulse rounded-full bg-red-500 align-middle" />}
        </div>
      </div>
    </div>
  )
}

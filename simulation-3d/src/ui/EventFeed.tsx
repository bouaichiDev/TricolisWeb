/**
 * Événements de tracking émis par l'étape courante, affichés en bas à droite
 * de la scène.
 */
import { Radio } from 'lucide-react'
import type { SimEvent } from '@/sim/model/types'
import { cn } from './cn'

const TONE: Record<SimEvent['tone'], string> = {
  info: 'border-l-blue-500',
  success: 'border-l-green-600',
  warning: 'border-l-amber-500',
  danger: 'border-l-red-600',
}

export function EventFeed({ events }: { events: SimEvent[] }) {
  if (!events.length) return null
  const shown = events.slice(-3)
  return (
    <div className="pointer-events-none absolute right-3 top-3 z-10 flex w-[min(300px,calc(100%-1.5rem))] flex-col gap-1.5 max-md:hidden" aria-live="polite" data-testid="event-feed">
      {shown.map((e, i) => (
        <div key={`${e.code}:${i}`} className={cn('toast-in rounded-xl border border-l-4 border-white/70 bg-white/95 px-3 py-2 shadow-lg backdrop-blur', TONE[e.tone])} style={{ animationDelay: `${i * 120}ms` }}>
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted">
            <Radio className="size-3" /> Tracking · {e.clock}
          </div>
          <div className="text-[12.5px] font-medium text-ink">{e.label}</div>
          <code className="font-mono text-[10.5px] text-slate-400">{e.code} · {e.entities.length} objet(s)</code>
        </div>
      ))}
    </div>
  )
}

/**
 * Historique (tracking) d'un objet, du plus récent au plus ancien.
 * Le premier élément est le « dernier événement ».
 */
import type { SimEvent } from '@/sim/model/types'
import { SectionTitle } from '../common'
import { cn } from '../cn'

const DOT: Record<SimEvent['tone'], string> = {
  info: 'bg-blue-500',
  success: 'bg-green-600',
  warning: 'bg-amber-500',
  danger: 'bg-red-600',
}

export function History({ events, title = 'Historique' }: { events: SimEvent[]; title?: string }) {
  const list = [...events].reverse()
  if (!list.length) return null
  const [last] = list
  return (
    <section className="mt-4" data-testid="history">
      <SectionTitle>Dernier événement</SectionTitle>
      <div className="mb-3 rounded-lg border border-line px-3 py-2 text-[12.5px]" data-testid="last-event">
        <div className="font-medium text-ink">{last.label}</div>
        <div className="text-[11.5px] text-muted">{last.clock} · <code className="font-mono">{last.code}</code></div>
      </div>
      <SectionTitle>{title} ({list.length})</SectionTitle>
      <ol className="relative ml-1.5 border-l border-line pl-4">
        {list.map((e, i) => (
          <li key={`${e.code}:${e.clock}:${i}`} className="relative pb-2.5 last:pb-0">
            <span className={cn('absolute -left-[21.5px] top-1.5 size-2.5 rounded-full ring-2 ring-white', DOT[e.tone])} />
            <div className="text-[12px] font-medium text-slate-800">{e.label}</div>
            <div className="text-[11px] text-muted">
              {e.clock}{e.step < 0 ? ' · antérieur au scénario' : ''}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

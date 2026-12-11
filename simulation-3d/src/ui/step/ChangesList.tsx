import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import type { Change } from '@/sim/engine/diff'
import { TONE_COLORS } from '@/sim/model/phases'

const LIMIT = 6

/** Repliée par défaut pour laisser la scène visible ; la liste s'ouvre au clic. */
export function ChangesList({ changes, onSelect }: { changes: Change[]; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  if (!changes.length) return null
  const shown = all ? changes : changes.slice(0, LIMIT)
  return (
    <div className="mt-3" data-testid="changes">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mb-1.5 flex w-full items-center justify-between text-[12px] font-bold uppercase tracking-wider text-muted hover:text-ink">
        <span>Ce qui change ({changes.length})</span>
        <span className="text-[11px] font-semibold normal-case tracking-normal text-brand">{open ? 'Masquer' : 'Afficher'}</span>
      </button>
      {open && <>
      <ul className="space-y-1">
        {shown.map((c, i) => (
          <li key={`${c.entity}:${c.field}:${i}`}>
            <button type="button" onClick={() => onSelect(c.entity)} className="w-full rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: TONE_COLORS[c.tone] }} />
                <span className="font-mono text-[11.5px] font-semibold text-ink">{c.reference}</span>
                <span className="text-muted">· {c.field}</span>
              </div>
              <div className="ml-4 mt-0.5 flex flex-wrap items-center gap-1 text-slate-600">
                <span className="text-slate-400 line-through decoration-slate-300">{c.from}</span>
                <ArrowRight className="size-3 text-slate-400" />
                <span className="font-medium text-slate-800">{c.to}</span>
              </div>
            </button>
          </li>
        ))}
      </ul>
      {changes.length > LIMIT && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 px-2 text-[12px] font-semibold text-brand hover:underline">
          {all ? 'Réduire' : `Voir les ${changes.length - LIMIT} autres`}
        </button>
      )}
      </>}
    </div>
  )
}

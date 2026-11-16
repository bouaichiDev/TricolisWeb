import { CheckCircle2, Circle, XCircle } from 'lucide-react'
import { cn } from '../../cn'

export function DecisionPanel({ title, options }: { title: string; options: Array<{ label: string; detail: string; chosen?: boolean }> }) {
  return (
    <div className="rounded-xl border border-line bg-slate-50/80 p-3" data-testid="decision-panel">
      <div className="mb-2 text-[12px] font-semibold text-ink">{title}</div>
      <ul className="space-y-1.5">
        {options.map((o) => (
          <li key={o.label} className={cn('flex gap-2 rounded-lg p-2 text-[12px]', o.chosen ? 'bg-blue-50 ring-1 ring-blue-200' : 'bg-white/70')}>
            {o.chosen ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand" /> : <Circle className="mt-0.5 size-4 shrink-0 text-slate-300" />}
            <div>
              <div className={cn('font-semibold', o.chosen ? 'text-navy-700' : 'text-slate-600')}>{o.label}</div>
              <div className="text-muted">{o.detail}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DiscrepancyPanel({ title, rows }: { title: string; rows: Array<{ label: string; expected: string; found: string; ok: boolean }> }) {
  const bad = rows.filter((r) => !r.ok).length
  return (
    <div className="rounded-xl border border-line bg-slate-50/80 p-3" data-testid="discrepancy-panel">
      <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-ink">
        <span>{title}</span>
        <span className={cn('rounded-full px-2 py-0.5 text-[11px]', bad ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700')}>
          {bad ? `${bad} écart${bad > 1 ? 's' : ''}` : 'Conforme'}
        </span>
      </div>
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-[10.5px] uppercase tracking-wider text-muted">
            <th className="pb-1 font-semibold">Objet</th><th className="pb-1 font-semibold">Attendu</th><th className="pb-1 font-semibold">Constaté</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line/70">
              <td className="py-1 pr-2 font-mono text-[11px]">{r.label}</td>
              <td className="py-1 pr-2 text-slate-600">{r.expected}</td>
              <td className={cn('py-1 font-medium', r.ok ? 'text-green-700' : 'text-red-700')}>
                <span className="inline-flex items-center gap-1">
                  {r.ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}{r.found}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

import { SCENARIOS } from '@/sim/scenarios'
import { cn } from './cn'

export function ScenarioList({ current, onChoose }: { current: string; onChoose: (id: string) => void }) {
  return (
    <nav aria-label="Scénarios" className="p-3">
      <h2 className="px-1 pb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Scénarios</h2>
      <ul className="space-y-1.5">
        {SCENARIOS.map((s) => {
          const active = s.id === current
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onChoose(s.id)}
                aria-current={active ? 'true' : undefined}
                data-testid={`scenario-${s.id}`}
                className={cn(
                  'group flex w-full items-start gap-3 rounded-xl border p-2.5 text-left transition',
                  active ? 'border-brand bg-blue-50 shadow-sm' : 'border-transparent hover:border-line hover:bg-slate-50',
                )}
              >
                <span className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-lg text-[12px] font-bold',
                  s.id === 'happy' ? 'bg-green-600 text-white' : active ? 'bg-brand text-white' : 'bg-slate-100 text-slate-600',
                )}>{s.code}</span>
                <span className="min-w-0">
                  <span className={cn('block text-[13px] font-semibold', active ? 'text-navy-700' : 'text-ink')}>{s.short}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-muted">{s.description}</span>
                  <span className="mt-1 block text-[10.5px] font-medium text-slate-400">{s.steps.length} étapes</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 rounded-lg bg-slate-50 p-2.5 text-[11px] leading-relaxed text-muted">
        Le Happy Flow passe par un dépôt pour montrer la chaîne complète ; une commande peut aussi être livrée en direct, sans réception ni stockage.
      </p>
    </nav>
  )
}

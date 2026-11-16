/**
 * Terminal mobile affiché sur la scène : l'écran de l'application Tricolis
 * Dépôt ou Chauffeur utilisé pendant l'étape. Pour une étape de bureau
 * (donneur d'ordre, planification, back-office), un simple rappel s'affiche.
 */
import { Monitor, Smartphone, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Simulation } from '@/app/useSimulation'
import { usePlayback } from '@/sim/engine/store'
import { FormBody } from './FormBodies'
import { mobileScreen } from './mobileScreen'
import { Phone } from './Phone'
import { ActionsBody, RouteBody, ScanBody } from './ScanBodies'

export function MobileTerminal({ sim }: { sim: Simulation }) {
  const [open, setOpen] = useState(true)
  const screen = useMemo(() => mobileScreen(sim.step, sim.before, sim.after), [sim.step, sim.before, sim.after])
  const progress = usePlayback(sim.store, (s) => Math.round(s.progress * 40) / 40)
  const clock = sim.step.clock.split('·').at(-1)?.trim() ?? ''

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} data-testid="mobile-open"
        className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-2 rounded-full bg-navy-900 px-3 py-2 text-[12px] font-semibold text-white shadow-lg">
        <Smartphone className="size-4" /> Terminal mobile
      </button>
    )
  }

  if (!screen) {
    return (
      <div className="absolute bottom-3 right-3 z-20 flex max-w-[260px] items-start gap-2 rounded-xl bg-white/95 p-3 text-[12px] shadow-lg" data-testid="mobile-idle">
        <Monitor className="mt-0.5 size-4 shrink-0 text-navy-700" />
        <div>
          <div className="font-semibold text-ink">{sim.step.actor} · poste de travail</div>
          <div className="text-muted">Étape réalisée dans l’application web (back-office ou portail) : aucun geste sur un terminal mobile.</div>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Masquer" className="text-muted hover:text-ink"><X className="size-3.5" /></button>
      </div>
    )
  }

  return (
    <div className="absolute bottom-3 right-3 z-20 h-[min(470px,calc(100%-1.5rem))] w-[236px] max-md:hidden">
      <button type="button" onClick={() => setOpen(false)} aria-label="Masquer le terminal mobile"
        className="absolute -left-3 -top-3 z-10 grid size-7 place-items-center rounded-full bg-white text-slate-600 shadow ring-1 ring-black/10 hover:text-ink">
        <X className="size-3.5" />
      </button>
      <Phone screen={screen} clock={clock}>
        {screen.kind === 'scan' && <ScanBody screen={screen} progress={progress} />}
        {screen.kind === 'route' && <RouteBody screen={screen} progress={progress} />}
        {screen.kind === 'actions' && <ActionsBody screen={screen} progress={progress} />}
        {!['scan', 'route', 'actions'].includes(screen.kind) && <FormBody screen={screen} progress={progress} world={sim.after} />}
      </Phone>
    </div>
  )
}

import { Info, Layers, LocateFixed, PanelRight, Video, VideoOff } from 'lucide-react'
import type { Simulation } from '@/app/useSimulation'
import { cn } from './cn'

type Drawer = 'none' | 'scenarios' | 'inspector'

function IconButton({ label, active, onClick, children, className }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={active}
      className={cn('inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-slate-200 transition hover:bg-white/10', active && 'bg-white/15 text-white', className)}
    >
      {children}
    </button>
  )
}

export function Header({ sim, drawer, setDrawer }: { sim: Simulation; drawer: Drawer; setDrawer: (d: Drawer) => void }) {
  const toggle = (d: Drawer) => setDrawer(drawer === d ? 'none' : d)
  return (
    <header className="flex items-center gap-3 bg-navy-900 px-3 text-white shadow-md">
      <IconButton label="Scénarios" active={drawer === 'scenarios'} onClick={() => toggle('scenarios')} className="lg:hidden">
        <Layers className="size-4" />
      </IconButton>
      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
          <rect width="32" height="32" rx="7" fill="#1e3a8a" />
          <path d="M8 11l8-4 8 4v10l-8 4-8-4z M8 11l8 4 8-4M16 15v10" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
        <div className="leading-tight">
          <div className="text-[15px] font-bold tracking-tight">Tricolis <span className="font-medium text-slate-300">· Simulateur logistique 3D</span></div>
          <div className="truncate text-[11px] text-slate-400 max-sm:hidden">{sim.scenario.title}</div>
        </div>
      </div>
      <span className="ml-2 hidden items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/30 md:inline-flex" title="Démonstration autonome : aucune lecture ni écriture dans les données Tricolis">
        <Info className="size-3.5" /> Démo · données fictives, aucune écriture
      </span>
      <div className="ml-auto flex items-center gap-1">
        <IconButton label={sim.autoCamera ? 'Caméra automatique activée' : 'Caméra libre'} active={sim.autoCamera} onClick={() => sim.setAutoCamera(!sim.autoCamera)}>
          {sim.autoCamera ? <Video className="size-4" /> : <VideoOff className="size-4" />}
          <span className="max-md:hidden">Caméra auto</span>
        </IconButton>
        <IconButton label="Vue d’ensemble" onClick={sim.resetView}>
          <LocateFixed className="size-4" /><span className="max-md:hidden">Vue d’ensemble</span>
        </IconButton>
        <IconButton label="Inspecteur" active={drawer === 'inspector'} onClick={() => toggle('inspector')} className="xl:hidden">
          <PanelRight className="size-4" />
        </IconButton>
      </div>
    </header>
  )
}

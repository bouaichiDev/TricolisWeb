import { Gauge, Info, LocateFixed, PanelLeft, PanelRight, Video } from 'lucide-react'
import type { Simulation } from '@/app/useSimulation'
import { CAMERA_MODES, QUALITY, type CameraMode, type Quality } from '@/app/viewSettings'
import { cn } from './cn'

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

function Picker<T extends string>({ icon, label, value, options, onChange, testId }: {
  icon: React.ReactNode; label: string; value: T; options: Record<T, { label: string; hint?: string }>; onChange: (v: T) => void; testId: string
}) {
  return (
    <label className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/10 pl-2.5 pr-1 text-[13px] text-slate-200" title={options[value].hint ?? label}>
      {icon}
      <span className="max-lg:hidden">{label}</span>
      <select
        aria-label={label} data-testid={testId} value={value} onChange={(e) => onChange(e.target.value as T)}
        className="h-7 rounded-md border-0 bg-navy-800 px-1.5 text-[13px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        {(Object.keys(options) as T[]).map((k) => <option key={k} value={k}>{options[k].label}</option>)}
      </select>
    </label>
  )
}

export function Header({ sim, scenariosOpen, toggleScenarios, inspectorOpen, toggleInspector }: {
  sim: Simulation
  scenariosOpen: boolean; toggleScenarios: () => void; inspectorOpen: boolean; toggleInspector: () => void
}) {
  return (
    <header className="flex items-center gap-2 bg-navy-900 px-3 text-white shadow-md">
      <IconButton label="Scénarios" active={scenariosOpen} onClick={toggleScenarios}>
        <PanelLeft className="size-4" />
      </IconButton>
      <div className="flex min-w-0 items-center gap-2.5">
        <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
          <rect width="32" height="32" rx="7" fill="#1e3a8a" />
          <path d="M8 11l8-4 8 4v10l-8 4-8-4z M8 11l8 4 8-4M16 15v10" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-bold tracking-tight">Tricolis <span className="font-medium text-slate-300 max-sm:hidden">· Simulateur logistique 3D</span></div>
          <div className="truncate text-[12px] text-slate-400 max-sm:hidden">{sim.scenario.title}</div>
        </div>
      </div>
      <span className="ml-2 hidden items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-1 text-[12px] font-semibold text-amber-300 ring-1 ring-amber-400/30 2xl:inline-flex" title="Démonstration autonome : aucune lecture ni écriture dans les données Tricolis">
        <Info className="size-3.5" /> Démo · données fictives
      </span>
      <div className="ml-auto flex items-center gap-1.5">
        <Picker icon={<Video className="size-4" />} label="Caméra" value={sim.cameraMode} options={CAMERA_MODES} onChange={(v: CameraMode) => sim.setCameraMode(v)} testId="camera-mode" />
        <Picker icon={<Gauge className="size-4" />} label="Graphismes" value={sim.quality} options={QUALITY} onChange={(v: Quality) => sim.setQuality(v)} testId="quality" />
        <IconButton label="Vue d’ensemble" onClick={sim.resetView}><LocateFixed className="size-4" /></IconButton>
        <IconButton label="Inspecteur" active={inspectorOpen} onClick={toggleInspector}>
          <PanelRight className="size-4" />
        </IconButton>
      </div>
    </header>
  )
}

/**
 * Cadre du terminal mobile, aux couleurs des applis Tricolis (plaque
 * anthracite, bleu quai, fond béton) : barre d'état, en-tête, fil d'Ariane,
 * contenu et navigation basse.
 */
import { Boxes, Home, LayoutList, ScanLine, Truck, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { ACTORS } from '@/sim/data/parties'
import type { MobileScreen } from './mobileScreen'
import { M } from './theme'


const NAV = {
  depot: [['Accueil', Home], ['Scanner', ScanLine], ['Stock', Boxes], ['Flux', LayoutList]],
  driver: [['Tournée', LayoutList], ['Scanner', ScanLine], ['Camion', Truck], ['Profil', UserRound]],
} as const

function activeTab(s: MobileScreen) {
  if (s.kind === 'scan') return 'Scanner'
  if (s.app === 'driver') return s.section.startsWith('Chargement') || s.section.startsWith('Restitution') ? 'Camion' : 'Tournée'
  return s.section.startsWith('Palettes') || s.section.startsWith('Emplacements') || s.section.startsWith('Inventaires') ? 'Stock' : 'Flux'
}

export function Phone({ screen, clock, children }: { screen: MobileScreen; clock: string; children: ReactNode }) {
  const user = ACTORS[screen.user]
  const tab = activeTab(screen)
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[30px] border-[7px] border-[#0d0f12] shadow-2xl ring-1 ring-black/40" style={{ background: M.bg, color: M.text, fontStretch: 'semi-condensed' }} data-testid="mobile-terminal">
      <div className="flex items-center justify-between px-4 pb-1 pt-1.5 text-[10px] font-semibold" style={{ background: M.anthracite, color: '#fff' }}>
        <span>{clock}</span>
        <span className="mx-auto h-3 w-14 rounded-full bg-black" />
        <span className="flex items-center gap-1">
          <span className="flex items-end gap-px">{[3, 5, 7, 9].map((h) => <span key={h} className="w-[2px] rounded-sm bg-white" style={{ height: h }} />)}</span>
          <span className="ml-1 inline-block h-2 w-4 rounded-[2px] border border-white/80 p-px"><span className="block h-full w-3/4 rounded-[1px] bg-white" /></span>
        </span>
      </div>
      <header className="flex items-center gap-2 px-3 pb-2.5 pt-1.5" style={{ background: M.anthracite, color: '#fff' }}>
        <span className="grid size-7 place-items-center rounded-md" style={{ background: M.primary }}>
          <svg viewBox="0 0 32 32" className="size-5" aria-hidden><path d="M8 11l8-4 8 4v10l-8 4-8-4z M8 11l8 4 8-4M16 15v10" fill="none" stroke={M.amber} strokeWidth="2.6" strokeLinejoin="round" /></svg>
        </span>
        <div className="min-w-0 leading-tight">
          <div className="text-[12.5px] font-bold">{screen.app === 'depot' ? 'Tricolis Dépôt' : 'Tricolis Chauffeur'}</div>
          <div className="truncate text-[10px] text-slate-300">{user?.name} · {screen.app === 'depot' ? (screen.user === 'clk-nadia' ? 'DEP-GRE' : 'DEP-LYS') : user?.role}</div>
        </div>
        <span className="ml-auto flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold"><span className="size-1.5 rounded-full bg-emerald-400" />Synchro</span>
      </header>
      <div className="px-3 py-2" style={{ background: M.primarySurface }}>
        <div className="text-[9.5px] font-bold uppercase tracking-wider" style={{ color: M.primary }} data-testid="mobile-section">{screen.section}</div>
        <div className="truncate text-[12.5px] font-bold">{screen.title}</div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2.5 py-2">{children}</div>
      <nav className="grid grid-cols-4 border-t bg-white px-1 pb-2 pt-1.5" style={{ borderColor: M.border }}>
        {NAV[screen.app].map(([label, Icon]) => (
          <span key={label} className="flex flex-col items-center gap-0.5 text-[9px] font-semibold" style={{ color: label === tab ? M.primary : M.muted }}>
            <Icon className="size-4" />{label}
          </span>
        ))}
      </nav>
    </div>
  )
}

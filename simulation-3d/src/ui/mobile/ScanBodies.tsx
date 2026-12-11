/**
 * Écrans de scan, d'itinéraire et de gestes enregistrés du terminal.
 * Les lignes apparaissent au rythme de l'animation de l'étape.
 */
import { CheckCircle2, Flag, MapPin, Navigation } from 'lucide-react'
import { ROAD_NODES } from '@/sim/layout/roads'
import { TONE_COLORS } from '@/sim/model/phases'
import type { MobileItem, MobileScreen } from './mobileScreen'
import { M } from './theme'

function Row({ item, done }: { item: MobileItem; done: boolean }) {
  return (
    <li className="flex items-center gap-2 rounded-lg border bg-white px-2 py-1.5" style={{ borderColor: M.border, opacity: done ? 1 : 0.35 }}>
      <CheckCircle2 className="size-3.5 shrink-0" style={{ color: done ? M.success : M.border }} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-mono text-[10.5px] font-bold">{item.ref}</div>
        <div className="truncate text-[9.5px]" style={{ color: M.muted }}>{done ? item.detail : 'En attente de scan'}</div>
      </div>
      <span className="size-2 shrink-0 rounded-full" style={{ background: TONE_COLORS[item.tone] }} />
    </li>
  )
}

export function ScanBody({ screen, progress }: { screen: MobileScreen; progress: number }) {
  const n = screen.items.length
  const done = Math.min(n, Math.floor(progress * n + 0.35))
  const last = screen.items[Math.max(0, done - 1)]
  return (
    <div className="space-y-2">
      <div className="relative h-24 overflow-hidden rounded-xl bg-[#0d1117]">
        {[['left-2 top-2', 'border-l-2 border-t-2'], ['right-2 top-2', 'border-r-2 border-t-2'], ['left-2 bottom-2', 'border-b-2 border-l-2'], ['right-2 bottom-2', 'border-b-2 border-r-2']].map(([pos, b]) => (
          <span key={pos} className={`absolute size-4 ${pos} ${b}`} style={{ borderColor: M.signal }} />
        ))}
        <span className="absolute inset-x-4 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444]" style={{ top: `${15 + ((progress * n * 100) % 100) * 0.7}%` }} />
        <div className="absolute inset-x-0 bottom-1.5 text-center font-mono text-[10px] font-bold text-white">{done ? last.ref : 'Visez le code-barres'}</div>
      </div>
      <div className="flex items-center justify-between text-[10.5px] font-semibold">
        <span>Colis lus</span>
        <span className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ background: done === n ? M.successSurface : M.primarySurface, color: done === n ? M.success : M.primary }} data-testid="mobile-counter">{done} / {n}</span>
      </div>
      <ul className="space-y-1">{screen.items.map((it, i) => <Row key={`${it.ref}${i}`} item={it} done={i < done} />)}</ul>
    </div>
  )
}

export function RouteBody({ screen, progress }: { screen: MobileScreen; progress: number }) {
  const from = screen.route ? ROAD_NODES[screen.route.from]?.label : '—'
  const to = screen.route ? ROAD_NODES[screen.route.to]?.label : '—'
  const x = 18 + progress * 164
  return (
    <div className="space-y-2">
      <svg viewBox="0 0 200 110" className="w-full rounded-xl bg-[#e7ecdf]" aria-hidden>
        <path d="M0 80 H200 M60 80 V20 M150 80 V30" stroke="#c9d2c0" strokeWidth="10" fill="none" />
        <path d="M18 80 C 60 80, 80 40, 110 55 S 160 80, 182 60" stroke={M.primary} strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray="6 4" />
        <circle cx="18" cy="80" r="5" fill={M.anthracite} />
        <circle cx="182" cy="60" r="6" fill={M.danger} />
        <rect x={x - 7} y={progress < 0.5 ? 68 - progress * 40 : 48 + (progress - 0.5) * 24} width="14" height="9" rx="2" fill={M.amber} stroke={M.anthracite} />
      </svg>
      <div className="space-y-1 rounded-xl bg-white p-2 text-[10.5px]">
        <div className="flex items-center gap-1.5"><Flag className="size-3" style={{ color: M.muted }} /><span className="truncate">{from}</span></div>
        <div className="flex items-center gap-1.5 font-semibold"><MapPin className="size-3" style={{ color: M.danger }} /><span className="truncate">{to}</span></div>
      </div>
      <div className="flex items-center justify-between rounded-xl bg-white p-2 text-[10.5px]">
        <span style={{ color: M.muted }}>Arrivée estimée</span>
        <span className="font-bold">{Math.max(0, Math.round((1 - progress) * 25))} min</span>
      </div>
      <button type="button" tabIndex={-1} className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-bold text-white" style={{ background: progress >= 1 ? M.success : M.primary }}>
        <Navigation className="size-3.5" />{progress >= 1 ? 'Arrivé — arrêt signalé' : 'Navigation en cours'}
      </button>
    </div>
  )
}

export function ActionsBody({ screen, progress }: { screen: MobileScreen; progress: number }) {
  const shown = Math.max(1, Math.ceil(progress * screen.items.length))
  return (
    <div className="space-y-2">
      <div className="text-[10.5px] font-semibold" style={{ color: M.muted }}>Gestes enregistrés sur l’appareil</div>
      <ul className="space-y-1">{screen.items.map((it, i) => <Row key={`${it.ref}${i}`} item={it} done={i < shown} />)}</ul>
      {!screen.items.length && <p className="rounded-lg bg-white p-2 text-[10.5px]" style={{ color: M.muted }}>Consultation — aucun geste à envoyer.</p>}
    </div>
  )
}

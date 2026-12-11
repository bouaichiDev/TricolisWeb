/**
 * Aperçu d'étiquette ZPL (100 × 150 mm, Code 128) — reproduction de
 * démonstration, rien n'est envoyé à une imprimante.
 */
import { Printer } from 'lucide-react'
import type { PackageState } from '@/sim/model/types'

function Bars({ seed }: { seed: string }) {
  const bars: Array<[number, number]> = []
  let x = 0
  for (let i = 0; x < 220; i++) {
    const c = seed.charCodeAt(i % seed.length) + i
    const w = 1 + (c % 3)
    bars.push([x, w])
    x += w + 1 + (c % 2)
  }
  return (
    <svg viewBox="0 0 220 44" className="h-11 w-full" aria-hidden>
      {bars.map(([bx, w]) => <rect key={bx} x={bx} y={0} width={w} height={44} fill="#0f172a" />)}
    </svg>
  )
}

export function LabelPanel({ pkg, reason }: { pkg: PackageState; reason: string }) {
  const ref = pkg.reference
  const zpl = [
    '^XA^CI28^PW812^LL1218',
    `^FO40,40^A0N,44,44^FD${pkg.provisional ? 'TRICOLIS · PROVISOIRE' : 'TRICOLIS'}^FS`,
    `^FO40,110^A0N,64,64^FD${ref}^FS`,
    `^FO40,200^BY3^BCN,180,Y,N,N^FD${ref}^FS`,
    `^FO40,440^A0N,32,32^FD${pkg.orderId ?? 'À rapprocher'}^FS`,
    '^XZ',
  ].join('\n')
  return (
    <div className="grid gap-3 rounded-xl border border-line bg-slate-50/80 p-3 sm:grid-cols-[150px_1fr]" data-testid="label-panel">
      <div className="rounded-md border-2 border-slate-900 bg-white p-2 shadow-sm">
        <div className={`-mx-2 -mt-2 mb-1.5 px-2 py-0.5 text-[10px] font-bold text-white ${pkg.provisional ? 'bg-orange-600' : 'bg-navy-700'}`}>
          {pkg.provisional ? 'PROVISOIRE' : 'TRICOLIS'}
        </div>
        <div className="font-mono text-[12px] font-bold text-ink">{ref}</div>
        <Bars seed={ref} />
        <div className="mt-1 text-[9.5px] text-slate-500">{pkg.orderId ?? 'Commande à rapprocher'}</div>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink"><Printer className="size-3.5" /> ZPL · 100 × 150 mm · 203 dpi</div>
        <div className="mt-0.5 text-[11px] text-muted">Motif d’impression : <code className="font-mono">{reason}</code></div>
        <pre className="scroll-thin mt-2 overflow-x-auto rounded-lg bg-navy-950 p-2 font-mono text-[10.5px] leading-relaxed text-emerald-300">{zpl}</pre>
      </div>
    </div>
  )
}

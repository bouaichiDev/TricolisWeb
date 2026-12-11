/**
 * Preuves : photo de dommage, signature, vérification d'identité.
 */
import { Camera, IdCard, PenLine } from 'lucide-react'

export function PhotoPanel({ reference, cause }: { reference: string; cause: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-red-200 bg-red-50/70 p-3" data-testid="photo-panel">
      <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-stone-300 to-stone-500 ring-1 ring-stone-400">
        <div className="absolute left-4 top-5 h-14 w-20 -rotate-6 rounded-sm bg-[#b08455] shadow-md">
          <svg viewBox="0 0 80 56" className="absolute inset-0" aria-hidden>
            <path d="M58 0 L50 18 L62 26 L48 56" fill="none" stroke="#3f2a14" strokeWidth="2.5" />
            <path d="M80 10 L64 22" fill="none" stroke="#3f2a14" strokeWidth="2" />
          </svg>
        </div>
        <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 font-mono text-[9px] text-white">IMG_0412</span>
      </div>
      <div className="min-w-0 text-[12px]">
        <div className="flex items-center gap-1.5 font-semibold text-red-800"><Camera className="size-3.5" /> Photo jointe — {reference}</div>
        <div className="mt-1 text-slate-700">Cause : <span className="font-medium">{cause}</span></div>
        <div className="mt-1 text-muted">Cause, commentaire et photo sont obligatoires pour déclarer un colis endommagé.</div>
      </div>
    </div>
  )
}

export function PodPanel({ recipient }: { recipient: string }) {
  return (
    <div className="rounded-xl border border-green-200 bg-green-50/70 p-3" data-testid="pod-panel">
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-green-800"><PenLine className="size-3.5" /> Signature du destinataire</div>
      <svg viewBox="0 0 300 80" className="mt-2 h-20 w-full rounded-lg bg-white ring-1 ring-green-200" aria-label={`Signature de ${recipient}`}>
        <path className="signature-path" d="M20 55 C 40 10, 55 70, 75 40 S 105 20, 115 50 S 140 65, 155 35 C 165 20, 175 60, 190 45 S 230 30, 250 50 L 280 42"
          fill="none" stroke="#1e3a8a" strokeWidth="3" strokeLinecap="round" />
        <line x1="16" y1="68" x2="284" y2="68" stroke="#cbd5e1" strokeDasharray="4 4" />
      </svg>
      <div className="mt-1.5 text-[12px] text-slate-700">Signé par <span className="font-semibold">{recipient}</span> · signataire informé · photo des colis jointe</div>
    </div>
  )
}

export function IdCheckPanel({ recipient, role, document }: { recipient: string; role: string; document: string }) {
  return (
    <div className="rounded-xl border border-line bg-slate-50/80 p-3 text-[12px]" data-testid="id-check-panel">
      <div className="flex items-center gap-1.5 font-semibold text-ink"><IdCard className="size-3.5 text-brand" /> Vérification du retirant</div>
      <dl className="mt-2 space-y-1">
        <div className="grid grid-cols-[96px_1fr] gap-2"><dt className="text-muted">Retirant</dt><dd className="font-medium">{recipient}</dd></div>
        <div className="grid grid-cols-[96px_1fr] gap-2"><dt className="text-muted">Qualité</dt><dd>{role}</dd></div>
        <div className="grid grid-cols-[96px_1fr] gap-2"><dt className="text-muted">Pièce</dt><dd className="font-mono">{document}</dd></div>
      </dl>
      <div className="mt-2 text-muted">Seuls le type de pièce et ses 4 derniers caractères sont conservés.</div>
    </div>
  )
}

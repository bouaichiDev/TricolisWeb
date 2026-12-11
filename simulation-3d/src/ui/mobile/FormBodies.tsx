/**
 * Écrans de saisie du terminal : signature, chronomètre de prestation,
 * encaissement, étiquette, constat de dommage, vérification d'identité.
 */
import { Camera, CreditCard, Printer } from 'lucide-react'
import type { World } from '@/sim/model/types'
import { formatElapsed, minutes } from '../step/panels/time'
import type { MobileScreen } from './mobileScreen'
import { M } from './theme'

const Btn = ({ children, tone = M.primary }: { children: React.ReactNode; tone?: string }) => (
  <button type="button" tabIndex={-1} className="w-full rounded-xl py-2 text-[11px] font-bold text-white" style={{ background: tone }}>{children}</button>
)
const Card = ({ children }: { children: React.ReactNode }) => <div className="space-y-1 rounded-xl bg-white p-2 text-[10.5px]">{children}</div>
const Line = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-2"><span style={{ color: M.muted }}>{k}</span><span className="text-right font-semibold">{v}</span></div>
)

export function FormBody({ screen, progress, world }: { screen: MobileScreen; progress: number; world: World }) {
  const p = screen.panel
  switch (screen.kind) {
    case 'signature': {
      const who = p?.kind === 'pod' ? p.recipient : '—'
      return (
        <div className="space-y-2">
          <Card><Line k="Signataire" v={who} /><Line k="Colis" v={`${screen.items.length || 1} remis`} /></Card>
          <svg viewBox="0 0 200 80" className="w-full rounded-xl bg-white" aria-label="Signature">
            <path d="M14 55 C 30 12, 42 70, 58 40 S 80 22, 88 50 S 108 62, 120 36 C 128 22, 136 58, 148 46 S 175 32, 188 44"
              fill="none" stroke={M.primary} strokeWidth="3" strokeLinecap="round" strokeDasharray="420" strokeDashoffset={420 * (1 - Math.min(progress * 1.4, 1))} />
            <line x1="10" y1="68" x2="190" y2="68" stroke={M.border} strokeDasharray="4 4" />
          </svg>
          <label className="flex items-center gap-1.5 text-[10px]"><input type="checkbox" readOnly checked tabIndex={-1} />Signataire informé</label>
          <Btn tone={progress > 0.8 ? M.success : M.primary}>{progress > 0.8 ? 'Preuve enregistrée' : 'Valider la livraison'}</Btn>
        </div>
      )
    }
    case 'timer': {
      const span = p?.kind === 'timer' ? minutes(p.to) - minutes(p.from) : 0
      const ended = p?.kind === 'timer' && world.records[p.recordId]?.status === 'ended'
      return (
        <div className="space-y-2">
          <div className="rounded-xl p-3 text-center text-white" style={{ background: M.anthracite }}>
            <div className="text-[9.5px] uppercase tracking-wider text-slate-300">Montage armoire</div>
            <div className="font-mono text-[26px] font-bold tabular-nums">{formatElapsed(ended ? span : span * progress)}</div>
            <div className="text-[9.5px]" style={{ color: M.signal }}>{ended ? 'Prestation terminée' : 'Chronomètre en cours'}</div>
          </div>
          <Btn tone={ended ? M.success : M.danger}>{ended ? 'Éléments : tous faits' : 'Terminer la prestation'}</Btn>
        </div>
      )
    }
    case 'collection': {
      const rec = p?.kind === 'collection' ? world.records[p.recordId] : undefined
      return (
        <div className="space-y-2">
          <Card><Line k="Montant" v={rec?.fields.Montant ?? '—'} /><Line k="Statut" v={rec?.status ?? '—'} /></Card>
          <div className="grid grid-cols-3 gap-1 text-[10px] font-semibold">
            {['Espèces', 'Carte', 'Chèque'].map((m) => (
              <span key={m} className="flex items-center justify-center gap-1 rounded-lg border py-1.5" style={m === 'Carte' ? { background: M.primary, color: '#fff', borderColor: M.primary } : { background: '#fff', borderColor: M.border }}>
                {m === 'Carte' && <CreditCard className="size-3" />}{m}
              </span>
            ))}
          </div>
          <p className="text-[9.5px]" style={{ color: M.muted }}>Déclaré par le chauffeur ; validé ensuite par le back-office.</p>
          <Btn>Déclarer l’encaissement</Btn>
        </div>
      )
    }
    case 'label':
      return (
        <div className="space-y-2">
          <Card><Line k="Format" v="ZPL · 100 × 150" /><Line k="Motif" v={p?.kind === 'label' ? p.reason : '—'} /></Card>
          <div className="rounded-lg border-2 border-black bg-white p-1.5 font-mono text-[10px] font-bold">{screen.items[0]?.ref ?? 'TRICOLIS'}<div className="mt-1 h-6 bg-[repeating-linear-gradient(90deg,#000_0_2px,#fff_2px_4px,#000_4px_5px,#fff_5px_8px)]" /></div>
          <Btn><span className="inline-flex items-center gap-1"><Printer className="size-3.5" />{progress > 0.6 ? 'Étiquette envoyée' : 'Imprimer'}</span></Btn>
        </div>
      )
    case 'damage':
      return (
        <div className="space-y-2">
          <Card><Line k="État" v="Endommagé" /><Line k="Cause" v="Écrasé (crushed)" /></Card>
          <div className="flex h-16 items-center justify-center gap-1 rounded-xl bg-stone-300 text-[10px] font-semibold text-stone-700"><Camera className="size-4" />{progress > 0.4 ? 'Photo jointe' : 'Prendre une photo'}</div>
          <p className="rounded-lg p-1.5 text-[9.5px]" style={{ background: '#FDEBE9', color: M.danger }}>Une anomalie « endommagé » sera ouverte pour le responsable.</p>
          <Btn tone={M.danger}>Enregistrer le constat</Btn>
        </div>
      )
    case 'identity': {
      const id = p?.kind === 'id-check' ? p : null
      return (
        <div className="space-y-2">
          <Card><Line k="Retirant" v={id?.recipient ?? '—'} /><Line k="Qualité" v="Mandataire" /><Line k="Pièce" v="CNI ···· 7K42" /></Card>
          <p className="text-[9.5px]" style={{ color: M.muted }}>Seuls le type de pièce et ses 4 derniers caractères sont enregistrés.</p>
          <Btn>Vérification faite</Btn>
        </div>
      )
    }
    default:
      return null
  }
}

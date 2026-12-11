/**
 * Petits composants d'interface partagés.
 */
import type { ReactNode } from 'react'
import { PHASES, TONE_COLORS, type Phase, type Tone } from '@/sim/model/phases'
import { cn } from './cn'

const TONE_BG: Record<Tone, string> = {
  neutral: 'bg-amber-50 text-amber-900 ring-amber-200',
  info: 'bg-blue-50 text-blue-800 ring-blue-200',
  progress: 'bg-violet-50 text-violet-800 ring-violet-200',
  success: 'bg-green-50 text-green-800 ring-green-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-300',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  stock: 'bg-slate-100 text-slate-700 ring-slate-300',
}

export function Badge({ tone = 'stock', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', TONE_BG[tone], className)}>
      {children}
    </span>
  )
}

export function PhaseBadge({ phase }: { phase: Phase }) {
  const def = PHASES[phase]
  return (
    <Badge tone={def.tone}>
      <span className="size-2 rounded-full" style={{ background: TONE_COLORS[def.tone] }} />
      {def.label}
    </Badge>
  )
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">{children}</h3>
      {aside}
    </div>
  )
}

export function Field({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[112px_1fr] gap-2 py-1 text-[13px]">
      <dt className="text-muted">{label}</dt>
      <dd className={cn('min-w-0 break-words text-ink', mono && 'font-mono text-[12px]')}>{children}</dd>
    </div>
  )
}

/** Libellé lisible d'un statut technique (codes backend affichés tels quels). */
export function StatusCode({ code }: { code: string }) {
  return <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">{code}</code>
}

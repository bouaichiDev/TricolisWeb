/**
 * Fiche colis : identité, client (donneur d'ordre) ≠ destinataire, commande,
 * localisation physique, statuts (phase + statuts réels), services, historique.
 */
import { Package } from 'lucide-react'
import { CUSTOMERS, RECIPIENTS } from '@/sim/data/parties'
import { ORDERS, PACKAGE_DEFS } from '@/sim/data/orders'
import { describeLoc, storageCode } from '@/sim/engine/describe'
import { LINE_STATUS_LABELS } from '@/sim/model/phases'
import type { PackageState, World } from '@/sim/model/types'
import { Field, PhaseBadge, SectionTitle, StatusCode } from '../common'
import { History } from './History'

export function PackageInfo({ pkg, world, onSelect }: { pkg: PackageState; world: World; onSelect: (id: string) => void }) {
  const order = pkg.orderId ? ORDERS[pkg.orderId] : null
  const def = PACKAGE_DEFS[pkg.id]
  const code = storageCode(world, pkg.loc)
  const pallet = pkg.loc.kind === 'pallet' ? world.pallets[pkg.loc.pallet] : null
  const events = world.events.filter((e) => e.entities.includes(pkg.id) || (pkg.orderId && e.entities.includes(pkg.orderId)))

  return (
    <article data-testid="package-info">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><Package className="size-5" /></div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{pkg.provisional ? 'Colis provisoire' : 'Colis'}</div>
          <h2 className="font-mono text-[16px] font-bold text-ink" data-testid="inspector-reference">{pkg.reference}</h2>
          <div className="mt-1"><PhaseBadge phase={pkg.phase} /></div>
        </div>
      </div>
      {pkg.ghost && (
        <p className="mt-3 rounded-lg bg-red-50 p-2 text-[12px] text-red-800 ring-1 ring-red-200">
          Absent physiquement. Le contour en pointillés montre où le système l’attend : {describeLoc(world, pkg.ghost)}.
        </p>
      )}
      <dl className="mt-3">
        <Field label="Type">{def?.content ?? 'Carton non identifié'} · taille {pkg.size}</Field>
        <Field label="Code-barres" mono>{pkg.barcode}</Field>
        {pkg.aliases.length > 0 && <Field label="Codes associés" mono>{pkg.aliases.join(', ')}</Field>}
        <Field label="Client">{order ? `${CUSTOMERS[order.customer].name} (donneur d’ordre)` : 'À rapprocher'}</Field>
        <Field label="Destinataire">{order ? RECIPIENTS[order.recipient].name : '—'}</Field>
        <Field label="Commande">
          {order ? <button type="button" className="font-mono text-[12px] text-brand hover:underline" onClick={() => onSelect(order.id)}>{order.number}</button> : '—'}
        </Field>
        <Field label="Localisation"><span data-testid="inspector-location">{describeLoc(world, pkg.loc)}</span></Field>
        {code && <Field label="Emplacement" mono>{code}{pallet ? ` (via ${pallet.reference})` : ''}</Field>}
      </dl>

      <section className="mt-3 rounded-xl bg-slate-50 p-3">
        <SectionTitle>Statuts métier</SectionTitle>
        <dl>
          <Field label="Ligne de service">
            {pkg.line ? <>{LINE_STATUS_LABELS[pkg.line]} <StatusCode code={pkg.line} /></> : '—'}
          </Field>
          {pkg.reception && (
            <Field label="Réception">
              <StatusCode code={`presence=${pkg.reception.presence}`} /> <StatusCode code={`condition=${pkg.reception.condition}`} />
            </Field>
          )}
        </dl>
      </section>

      {order && (
        <section className="mt-3">
          <SectionTitle>Services de la commande</SectionTitle>
          <ul className="space-y-1">
            {order.services.map((s) => (
              <li key={s.number} className="flex items-center justify-between gap-2 rounded-lg border border-line px-2 py-1.5 text-[12px]">
                <span><span className="font-semibold">{s.code}</span> · {s.label}</span>
                <StatusCode code={world.records[s.number]?.status ?? '—'} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <History events={events} />
    </article>
  )
}

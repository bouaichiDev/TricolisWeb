/**
 * Fiches palette, véhicule et document.
 */
import { Boxes, FileText, Truck } from 'lucide-react'
import { ACTORS, VEHICLES } from '@/sim/data/parties'
import { describeLoc, RECORD_TYPE_LABELS } from '@/sim/engine/describe'
import { ROAD_NODES } from '@/sim/layout/roads'
import type { PalletState, RecordState, World } from '@/sim/model/types'
import { Field, PhaseBadge, SectionTitle, StatusCode } from '../common'
import { History } from './History'

function Contents({ ids, world, onSelect }: { ids: string[]; world: World; onSelect: (id: string) => void }) {
  if (!ids.length) return <p className="text-[12px] text-muted">Aucun colis.</p>
  return (
    <ul className="space-y-1">
      {ids.map((id) => (
        <li key={id}>
          <button type="button" onClick={() => onSelect(id)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-line px-2 py-1.5 text-left hover:bg-slate-50">
            <span className="font-mono text-[12px] font-semibold">{world.packages[id].reference}</span>
            <PhaseBadge phase={world.packages[id].phase} />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Head({ icon, kind, title }: { icon: React.ReactNode; kind: string; title: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700">{icon}</div>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{kind}</div>
        <h2 className="font-mono text-[16px] font-bold text-ink" data-testid="inspector-reference">{title}</h2>
      </div>
    </div>
  )
}

export function PalletInfo({ pallet, world, onSelect }: { pallet: PalletState; world: World; onSelect: (id: string) => void }) {
  const ids = Object.values(world.packages).filter((p) => p.loc.kind === 'pallet' && p.loc.pallet === pallet.id).map((p) => p.id)
  const orders = new Set(ids.map((id) => world.packages[id].orderId))
  return (
    <article data-testid="pallet-info">
      <Head icon={<Boxes className="size-5" />} kind="Palette" title={pallet.reference} />
      <dl className="mt-3">
        <Field label="Statut"><StatusCode code={pallet.status} /></Field>
        <Field label="Dépôt">{pallet.depot}</Field>
        <Field label="Localisation"><span data-testid="inspector-location">{describeLoc(world, pallet.loc)}</span></Field>
        <Field label="Commandes">{orders.size ? `${orders.size} commande(s) — une palette n’appartient à aucune commande` : '—'}</Field>
      </dl>
      <section className="mt-3"><SectionTitle>Colis sur la palette ({ids.length})</SectionTitle><Contents ids={ids} world={world} onSelect={onSelect} /></section>
      <History events={world.events.filter((e) => e.entities.includes(pallet.id))} />
    </article>
  )
}

export function VehicleInfo({ id, world, onSelect }: { id: string; world: World; onSelect: (id: string) => void }) {
  const v = VEHICLES[id]
  const node = world.vehicles[id].node
  const driver = Object.values(world.actors).find((a) => a.spot === `vehicle:${id}`)
  const ids = Object.values(world.packages).filter((p) => p.loc.kind === 'vehicle' && p.loc.vehicle === id).map((p) => p.id)
  return (
    <article data-testid="vehicle-info">
      <Head icon={<Truck className="size-5" />} kind="Véhicule" title={`${id} · ${v.label}`} />
      <dl className="mt-3">
        <Field label="Immatriculation" mono>{v.plate}</Field>
        <Field label="Capacité">{v.capacity}</Field>
        <Field label="Position"><span data-testid="inspector-location">{ROAD_NODES[node].label}</span></Field>
        <Field label="Caisse">{world.vehicles[id].cargoOpen ? 'Portes ouvertes' : 'Fermée'}</Field>
        <Field label="En cabine">{driver ? ACTORS[driver.id].name : '—'}</Field>
      </dl>
      <section className="mt-3"><SectionTitle>Colis à bord ({ids.length})</SectionTitle><Contents ids={ids} world={world} onSelect={onSelect} /></section>
    </article>
  )
}

export function RecordInfo({ record, world }: { record: RecordState; world: World }) {
  return (
    <article data-testid="record-info">
      <Head icon={<FileText className="size-5" />} kind={RECORD_TYPE_LABELS[record.type]} title={record.reference} />
      <dl className="mt-3">
        <Field label="Statut"><StatusCode code={record.status} /></Field>
        {Object.entries(record.fields).filter(([, v]) => v).map(([k, v]) => <Field key={k} label={k}>{v}</Field>)}
      </dl>
      <History events={world.events.filter((e) => e.entities.includes(record.id))} />
    </article>
  )
}

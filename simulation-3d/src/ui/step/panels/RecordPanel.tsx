import { FileText } from 'lucide-react'
import { RECORD_TYPE_LABELS } from '@/sim/engine/describe'
import type { RecordState } from '@/sim/model/types'
import { StatusCode } from '../../common'

export function RecordPanel({ record, onSelect }: { record: RecordState; onSelect: (id: string) => void }) {
  return (
    <div className="rounded-xl border border-line bg-slate-50/80 p-3" data-testid="record-panel">
      <button type="button" onClick={() => onSelect(record.id)} className="flex w-full items-center gap-2 text-left">
        <FileText className="size-4 text-brand" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{RECORD_TYPE_LABELS[record.type]}</span>
        <span className="ml-auto"><StatusCode code={record.status} /></span>
      </button>
      <div className="mt-1 font-mono text-[13px] font-bold text-ink">{record.reference}</div>
      <dl className="mt-2 space-y-1">
        {Object.entries(record.fields).filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="grid grid-cols-[110px_1fr] gap-2 text-[12px]">
            <dt className="text-muted">{k}</dt>
            <dd className="text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

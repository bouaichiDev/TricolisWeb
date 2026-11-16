import type { Simulation } from '@/app/useSimulation'
import type { StepPanel } from '@/sim/model/types'
import { DecisionPanel, DiscrepancyPanel } from './DecisionPanels'
import { LabelPanel } from './LabelPanel'
import { IdCheckPanel, PhotoPanel, PodPanel } from './ProofPanels'
import { RecordPanel } from './RecordPanel'
import { TimerPanel } from './TimerPanel'

export function StepPanelView({ panel, sim }: { panel: StepPanel; sim: Simulation }) {
  switch (panel.kind) {
    case 'order':
    case 'tour':
    case 'collection': {
      const record = sim.after.records[panel.recordId]
      return record ? <RecordPanel record={record} onSelect={sim.select} /> : null
    }
    case 'label': {
      const pkg = sim.after.packages[panel.packageId]
      return pkg ? <LabelPanel pkg={pkg} reason={panel.reason} /> : null
    }
    case 'photo':
      return <PhotoPanel reference={sim.after.packages[panel.packageId]?.reference ?? panel.packageId} cause={panel.cause} />
    case 'decision':
      return <DecisionPanel title={panel.title} options={panel.options} />
    case 'pod':
      return <PodPanel recipient={panel.recipient} key={sim.index} />
    case 'timer':
      return <TimerPanel from={panel.from} to={panel.to} store={sim.store} record={sim.after.records[panel.recordId]} />
    case 'discrepancy':
      return <DiscrepancyPanel title={panel.title} rows={panel.rows} />
    case 'id-check':
      return <IdCheckPanel recipient={panel.recipient} role={panel.role} document={panel.document} />
  }
}

/**
 * Mise en page : en-tête, scénarios (gauche, rétractable), scène 3D (centre,
 * la plus grande possible), inspecteur (droite, rétractable), timeline (bas).
 * Sur tablette, les panneaux latéraux deviennent des tiroirs.
 */
import { lazy, Suspense, useState } from 'react'
import { EventFeed } from '@/ui/EventFeed'
import { Header } from '@/ui/Header'
import { Inspector } from '@/ui/inspector/Inspector'
import { MobileTerminal } from '@/ui/mobile/MobileTerminal'
import { Recap } from '@/ui/Recap'
import { ScenarioList } from '@/ui/ScenarioList'
import { StepCard } from '@/ui/step/StepCard'
import { Timeline } from '@/ui/timeline/Timeline'
import { cn } from '@/ui/cn'
import { LabelOverlay } from '@/scene/labels/LabelOverlay'
import { LabelRegistry } from '@/scene/labels/registry'
import { useLabelSpecs } from './useLabelSpecs'
import { useMedia } from './useMedia'
import { useSimulation } from './useSimulation'

const SceneCanvas = lazy(() => import('@/scene/SceneCanvas').then((m) => ({ default: m.SceneCanvas })))

export function App() {
  const sim = useSimulation()
  const lg = useMedia('(min-width: 1024px)')
  const xl = useMedia('(min-width: 1280px)')
  const [drawer, setDrawer] = useState<'none' | 'scenarios' | 'inspector'>('none')
  const [scenariosOpen, setScenariosOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [recapClosedFor, setRecapClosedFor] = useState<string | null>(null)
  const recapOpen = sim.finished && recapClosedFor !== sim.scenario.id
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [labels] = useState(() => new LabelRegistry())
  const labelSpecs = useLabelSpecs(sim, hoveredId)
  const showScenarios = lg ? scenariosOpen : drawer === 'scenarios'
  const inspectorDocked = xl && inspectorOpen
  const columns = [lg && scenariosOpen ? '272px' : null, 'minmax(0,1fr)', inspectorDocked ? '340px' : null].filter(Boolean).join(' ')

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[56px_minmax(0,1fr)_auto] overflow-hidden">
      <Header
        sim={sim}
        scenariosOpen={lg ? scenariosOpen : drawer === 'scenarios'} toggleScenarios={() => (lg ? setScenariosOpen((v) => !v) : setDrawer(drawer === 'scenarios' ? 'none' : 'scenarios'))}
        inspectorOpen={xl ? inspectorOpen : drawer === 'inspector'} toggleInspector={() => (xl ? setInspectorOpen((v) => !v) : setDrawer(drawer === 'inspector' ? 'none' : 'inspector'))}
      />
      <div className="relative grid min-h-0" style={{ gridTemplateColumns: columns }}>
        <aside className={cn(
          'scroll-thin min-h-0 overflow-y-auto border-r border-line bg-surface',
          !lg && 'absolute inset-y-0 left-0 z-30 w-[300px] shadow-2xl',
          !showScenarios && 'hidden',
        )}>
          <ScenarioList current={sim.scenario.id} onChoose={(id) => { sim.chooseScenario(id); setDrawer('none'); setRecapClosedFor(null) }} />
        </aside>

        <main className="relative min-h-0 min-w-0 bg-[#cfdbe6]" aria-label="Scène 3D">
          <Suspense fallback={<div className="grid h-full place-items-center text-sm text-muted">Chargement de la scène 3D…</div>}>
            <SceneCanvas
              timeline={sim.timeline} store={sim.store} before={sim.before} after={sim.after}
              preset={sim.step.camera} cameraMode={sim.cameraMode} quality={sim.quality} resetKey={sim.resetKey}
              selectedId={sim.selectedId} select={sim.select} hoveredId={hoveredId} hover={setHoveredId} labels={labels} follow={sim.movingVehicle}
            />
          </Suspense>
          <LabelOverlay registry={labels} specs={labelSpecs} />
          <StepCard sim={sim} />
          <EventFeed events={sim.after.events.filter((e) => e.step === sim.index)} key={`${sim.scenario.id}:${sim.index}`} />
          <MobileTerminal sim={sim} />
        </main>

        <aside className={cn(
          'scroll-thin min-h-0 overflow-y-auto border-l border-line bg-surface',
          !inspectorDocked && 'absolute inset-y-0 right-0 z-30 w-[360px] max-w-[92vw] shadow-2xl',
          !inspectorDocked && drawer !== 'inspector' && 'hidden',
        )}>
          <Inspector sim={sim} />
        </aside>
      </div>
      <Timeline sim={sim} />
      {recapOpen && <Recap sim={sim} onClose={() => setRecapClosedFor(sim.scenario.id)} onReplay={() => { setRecapClosedFor(null); sim.store.dispatch({ type: 'restart' }) }} />}
    </div>
  )
}

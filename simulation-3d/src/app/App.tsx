/**
 * Mise en page : en-tête, scénarios (gauche), scène 3D (centre),
 * inspecteur (droite), timeline (bas). Sur tablette, les panneaux
 * latéraux deviennent des tiroirs ouverts depuis l'en-tête.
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
import { useSimulation } from './useSimulation'

const SceneCanvas = lazy(() => import('@/scene/SceneCanvas').then((m) => ({ default: m.SceneCanvas })))

export function App() {
  const sim = useSimulation()
  const [drawer, setDrawer] = useState<'none' | 'scenarios' | 'inspector'>('none')
  const [recapClosedFor, setRecapClosedFor] = useState<string | null>(null)
  const recapOpen = sim.finished && recapClosedFor !== sim.scenario.id
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [labels] = useState(() => new LabelRegistry())
  const labelSpecs = useLabelSpecs(sim, hoveredId)

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[56px_minmax(0,1fr)_auto] overflow-hidden">
      <Header sim={sim} drawer={drawer} setDrawer={setDrawer} />
      <div className="relative grid min-h-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[272px_minmax(0,1fr)] xl:grid-cols-[272px_minmax(0,1fr)_352px]">
        <aside className={cn(
          'scroll-thin min-h-0 overflow-y-auto border-r border-line bg-surface',
          'max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:w-[300px] max-lg:shadow-2xl',
          drawer !== 'scenarios' && 'max-lg:hidden',
        )}>
          <ScenarioList current={sim.scenario.id} onChoose={(id) => { sim.chooseScenario(id); setDrawer('none'); setRecapClosedFor(null) }} />
        </aside>

        <main className="relative min-h-0 min-w-0 bg-[#dbe7f3]" aria-label="Scène 3D">
          <Suspense fallback={<div className="grid h-full place-items-center text-sm text-muted">Chargement de la scène 3D…</div>}>
            <SceneCanvas
              timeline={sim.timeline} store={sim.store} before={sim.before} after={sim.after}
              preset={sim.step.camera} autoCamera={sim.autoCamera} resetKey={sim.resetKey}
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
          'max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:w-[360px] max-xl:max-w-[92vw] max-xl:shadow-2xl',
          drawer !== 'inspector' && 'max-xl:hidden',
        )}>
          <Inspector sim={sim} />
        </aside>
      </div>
      <Timeline sim={sim} />
      {recapOpen && <Recap sim={sim} onClose={() => setRecapClosedFor(sim.scenario.id)} onReplay={() => { setRecapClosedFor(null); sim.store.dispatch({ type: 'restart' }) }} />}
    </div>
  )
}

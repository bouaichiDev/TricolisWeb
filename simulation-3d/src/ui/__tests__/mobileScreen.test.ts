import { describe, expect, it } from 'vitest'
import { ROLES } from '@/sim/data/parties'
import { buildTimeline, frameBefore } from '@/sim/engine/timeline'
import { SCENARIOS } from '@/sim/scenarios'
import { happyFlow } from '@/sim/scenarios/happy'
import { depotPickup } from '@/sim/scenarios/depotPickup'
import { services } from '@/sim/scenarios/services'
import { mobileScreen } from '../mobile/mobileScreen'

const screenAt = (scenario: typeof happyFlow, id: string) => {
  const t = buildTimeline(scenario)
  const i = scenario.steps.findIndex((s) => s.id === id)
  return mobileScreen(scenario.steps[i], frameBefore(t, i), t.frames[i])
}

describe('terminal mobile', () => {
  it('ouvre l’appli Dépôt pour le magasinier et l’appli Chauffeur pour le chauffeur', () => {
    expect(screenAt(happyFlow, 'reception-scan')).toMatchObject({ app: 'depot', user: 'clk-lucas', section: 'Réceptions', kind: 'scan' })
    expect(screenAt(happyFlow, 'loading')).toMatchObject({ app: 'driver', user: 'drv-sophie', section: 'Chargement du camion', kind: 'scan' })
    expect(screenAt(happyFlow, 'pickup-scan')).toMatchObject({ app: 'driver', user: 'drv-karim' })
    expect(screenAt(happyFlow, 'delivery-drive')).toMatchObject({ app: 'driver', kind: 'route', route: { from: 'j-depotA-out', to: 'customer-curb' } })
  })

  it('ne montre aucun terminal pour une étape de bureau', () => {
    expect(screenAt(happyFlow, 'order')).toBeNull()
    expect(screenAt(happyFlow, 'planning')).toBeNull()
  })

  it('affiche les écrans de saisie : signature, chronomètre, encaissement, identité', () => {
    expect(screenAt(happyFlow, 'pod')).toMatchObject({ app: 'driver', kind: 'signature' })
    expect(screenAt(services, 'work')?.kind).toBe('timer')
    expect(screenAt(services, 'collect')?.kind).toBe('collection')
    expect(screenAt(depotPickup, 'verify')).toMatchObject({ app: 'depot', kind: 'identity', section: 'Retraits client' })
    expect(screenAt(depotPickup, 'handover')).toMatchObject({ app: 'depot', kind: 'signature' })
  })

  it('couvre chaque étape terrain de chaque scénario', () => {
    for (const s of SCENARIOS) {
      const t = buildTimeline(s)
      s.steps.forEach((step, i) => {
        const screen = mobileScreen(step, frameBefore(t, i), t.frames[i])
        if (step.actor === ROLES.driver || step.actor === ROLES.clerk) {
          expect(screen, `${s.id}/${step.id}`).not.toBeNull()
          expect(screen!.section.length).toBeGreaterThan(0)
          if (screen!.kind === 'scan') expect(screen!.items.length).toBe(t.frames[i].scans.length)
        }
      })
    }
  })
})

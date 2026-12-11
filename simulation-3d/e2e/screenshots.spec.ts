/**
 * Captures d'écran de la documentation : étapes clés de chaque scénario,
 * prises à la fin de l'animation de l'étape. `npm run screenshots`.
 */
import { test } from '@playwright/test'
import { fast, gotoStep, openScenario } from './helpers'

const SHOTS: Array<[scenario: string, steps: number[]]> = [
  ['happy', [0, 5, 7, 9, 10, 12, 14, 15, 18, 19]],
  ['unknown-barcode', [1, 4]],
  ['undeclared', [2, 4]],
  ['damaged', [2, 5]],
  ['missing', [2]],
  ['transfer', [5, 7]],
  ['failed-delivery', [3, 4]],
  ['return', [5]],
  ['depot-pickup', [1, 3]],
  ['inventory', [2, 4]],
  ['services', [3, 5, 7]],
]

for (const [scenario, steps] of SHOTS) {
  test(`captures — ${scenario}`, async ({ page }) => {
    await openScenario(page, scenario)
    await fast(page)
    for (const step of steps) {
      await gotoStep(page, step)
      await page.waitForTimeout(400)
      const name = `${scenario}-${String(step + 1).padStart(2, '0')}`
      await page.screenshot({ path: `docs/screenshots/${name}.png` })
    }
  })
}

/** Images prises pendant l'animation : chariot, déchargement, scan, trajet. */
const MOTION: Array<[scenario: string, step: number, at: number, name: string]> = [
  ['happy', 7, 0.45, 'motion-unloading'],
  ['happy', 10, 0.55, 'motion-forklift-putaway'],
  ['happy', 14, 0.5, 'motion-loading-scan'],
  ['happy', 16, 0.5, 'motion-delivery-drive'],
  ['transfer', 1, 0.5, 'motion-forklift-pick'],
]

for (const [scenario, step, at, name] of MOTION) {
  test(`captures — animation ${name}`, async ({ page }) => {
    await openScenario(page, scenario)
    await gotoStep(page, Math.max(step - 1, 0))
    await page.getByTestId(`step-${step}`).click()
    await page.waitForFunction((target) => (window.__simDebug?.progress() ?? 0) >= target, at, { timeout: 60_000, polling: 'raf' })
    await page.getByTestId('ctl-play').click()
    await page.screenshot({ path: `docs/screenshots/${name}.png` })
  })
}

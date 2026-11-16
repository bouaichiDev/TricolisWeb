/** Revue visuelle ponctuelle (non incluse dans la suite) : `npx playwright test e2e/review.spec.ts`. */
import { test } from '@playwright/test'
import { fast, gotoStep, openScenario } from './helpers'

const SHOTS: Array<[string, number, number, string]> = [
  ['happy', 4, 0.45, 'r-pickup-load'],
  ['happy', 7, 0.5, 'r-reception-unload'],
  ['happy', 10, 0.6, 'r-putaway-jack'],
  ['happy', 17, 0.5, 'r-delivery'],
]

for (const [scenario, step, at, name] of SHOTS) {
  test(name, async ({ page }) => {
    await openScenario(page, scenario)
    await page.getByTestId('quality').selectOption('high')
    await page.waitForFunction(() => (window.__simDebug?.frames() ?? 0) > 3, null, { timeout: 60_000 })
    await fast(page)
    await gotoStep(page, Math.max(step - 1, 0))
    await page.getByTestId('speed-1').click()
    await page.getByTestId(`step-${step}`).click()
    await page.waitForFunction((target) => (window.__simDebug?.progress() ?? 0) >= target, at, { timeout: 90_000, polling: 'raf' })
    await page.getByTestId('ctl-play').click()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `test-results/${name}.png` })
  })
}

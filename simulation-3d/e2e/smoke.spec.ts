import { expect, test } from '@playwright/test'
import { fast, gotoStep, openScenario } from './helpers'

test('la scène 3D se charge sans erreur console', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await openScenario(page)
  await fast(page)
  await gotoStep(page, 4)
  await page.screenshot({ path: 'test-results/smoke.png' })
  expect(errors).toEqual([])
})

import { expect, test } from '@playwright/test'
import { openScenario } from './helpers'

test.describe('tablette paysage (1024 × 768)', () => {
  test.use({ viewport: { width: 1024, height: 768 } })

  test('scénarios visibles, inspecteur en tiroir, timeline au toucher', async ({ page }) => {
    await openScenario(page, 'happy')
    await expect(page.getByTestId('scenario-damaged')).toBeVisible()
    await expect(page.getByTestId('inspector')).toBeHidden()
    await page.getByTestId('scenario-damaged').click()
    await page.getByRole('button', { name: 'Inspecteur' }).click()
    await expect(page.getByTestId('inspector-reference')).toHaveText('TRC-PKG-031')
    await page.getByTestId('step-3').tap()
    await expect(page.getByTestId('timeline-position')).toHaveText('Étape 4 / 7')
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
    await page.screenshot({ path: 'docs/screenshots/tablet-landscape.png' })
  })
})

test.describe('tablette portrait (768 × 1024)', () => {
  test.use({ viewport: { width: 768, height: 1024 } })

  test('les deux panneaux s’ouvrent en tiroirs', async ({ page }) => {
    await openScenario(page, 'happy')
    await expect(page.getByTestId('scenario-damaged')).toBeHidden()
    await page.getByRole('button', { name: 'Scénarios' }).click()
    await page.getByTestId('scenario-transfer').click()
    await expect(page.getByTestId('timeline-position')).toHaveText('Étape 1 / 8')
    await expect(page.getByTestId('scenario-transfer')).toBeHidden()
    await page.getByRole('button', { name: 'Inspecteur' }).click()
    await expect(page.getByTestId('inspector-reference')).toHaveText('TRC-PKG-020')
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
    await page.screenshot({ path: 'docs/screenshots/tablet-portrait.png' })
  })
})

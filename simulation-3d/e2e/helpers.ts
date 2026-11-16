import { expect, type Page } from '@playwright/test'

/** Ouvre un scénario et attend que la scène 3D ait réellement rendu des images. */
export async function openScenario(page: Page, id = 'happy') {
  await page.goto(`/#/${id}`)
  await expect(page.getByTestId('step-card')).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  await page.waitForFunction(() => (window.__simDebug?.frames() ?? 0) > 5, null, { timeout: 60_000 })
}

/** Fige la lecture puis saute à une étape, en attendant la fin de son animation. */
export async function gotoStep(page: Page, index: number) {
  await page.getByTestId(`step-${index}`).click()
  await expect(page.getByTestId('timeline-position')).toContainText(`Étape ${index + 1} /`)
  await expect(page.getByTestId('playback-mode')).toHaveText('pause', { timeout: 120_000 })
}

/** Passe la vitesse à ×4 pour raccourcir les animations. */
export async function fast(page: Page) {
  await page.getByTestId('speed-4').click()
}

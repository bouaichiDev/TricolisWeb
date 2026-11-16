import { expect, test } from '@playwright/test'
import { fast, gotoStep, openScenario } from './helpers'

const ALL = [
  ['happy', 20], ['unknown-barcode', 7], ['undeclared', 7], ['damaged', 7], ['missing', 5], ['transfer', 8],
  ['failed-delivery', 9], ['return', 6], ['depot-pickup', 5], ['inventory', 6], ['services', 8],
] as const

test('chaque scénario se charge depuis le panneau gauche, sans erreur', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await openScenario(page)
  for (const [id, steps] of ALL) {
    await page.getByTestId(`scenario-${id}`).click()
    await expect(page.getByTestId(`scenario-${id}`)).toHaveAttribute('aria-current', 'true')
    await expect(page.getByTestId('timeline-position')).toHaveText(`Étape 1 / ${steps}`)
    await expect(page.getByTestId(`step-${steps - 1}`)).toBeVisible()
    await expect(page.getByTestId('inspector-reference')).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('navigation : suivante, précédente, clic sur une étape, recommencer', async ({ page }) => {
  await openScenario(page, 'happy')
  await fast(page)
  await page.getByTestId('ctl-next').click()
  await expect(page.getByTestId('timeline-position')).toHaveText('Étape 2 / 20')
  await expect(page.getByTestId('step-title')).toHaveText('Planification de l’enlèvement')
  await page.getByTestId('ctl-prev').click()
  await expect(page.getByTestId('timeline-position')).toHaveText('Étape 1 / 20')
  await gotoStep(page, 12)
  await expect(page.getByTestId('step-title')).toHaveText('Préparation de la tournée')
  await page.getByTestId('ctl-restart').click()
  await expect(page.getByTestId('timeline-position')).toHaveText('Étape 1 / 20')
  await expect(page.getByTestId('playback-mode')).toHaveText('lecture')
  await page.getByTestId('ctl-play').click()
  await expect(page.getByTestId('playback-mode')).toHaveText('pause')
})

test('lecture continue et changement de vitesse', async ({ page }) => {
  await openScenario(page, 'happy')
  await page.getByTestId('ctl-play').click()
  await expect(page.getByTestId('playback-mode')).toHaveText('lecture')
  await page.getByTestId('speed-4').click()
  await expect(page.getByTestId('speed-4')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('timeline-position')).not.toHaveText('Étape 1 / 20', { timeout: 15_000 })
  await page.getByTestId('ctl-play').click()
  const at = await page.getByTestId('timeline-position').textContent()
  await page.waitForTimeout(1500)
  await expect(page.getByTestId('timeline-position')).toHaveText(at!)
})

test('le récapitulatif s’affiche en fin de scénario', async ({ page }) => {
  await openScenario(page, 'missing')
  await fast(page)
  await page.getByTestId('ctl-play').click()
  const recap = page.getByTestId('recap')
  await expect(recap).toBeVisible({ timeout: 60_000 })
  await expect(recap).toContainText('Colis manquant à la réception')
  await expect(recap).toContainText('TRC-PKG-031')
  await expect(recap).toContainText('Manquant à la réception')
  await recap.getByRole('button', { name: 'Fermer', exact: true }).click()
  await expect(recap).toBeHidden()
})

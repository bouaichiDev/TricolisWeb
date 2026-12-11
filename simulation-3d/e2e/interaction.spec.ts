import { expect, test } from '@playwright/test'
import { fast, gotoStep, openScenario } from './helpers'

test('un clic dans la scène 3D sélectionne le colis visé', async ({ page }) => {
  await openScenario(page, 'happy')
  await fast(page)
  await gotoStep(page, 8)
  await page.getByTestId('pick-PKG-002').click()
  await expect(page.getByTestId('inspector-reference')).toHaveText('TRC-PKG-002')
  await page.waitForTimeout(1500)
  const p = await page.evaluate(() => window.__simDebug?.project('package:PKG-003'))
  expect(p?.visible).toBe(true)
  await page.mouse.click(p!.x, p!.y)
  await expect(page.getByTestId('inspector-reference')).toHaveText('TRC-PKG-003')
})

test('sélection d’une palette, d’un véhicule et d’un document', async ({ page }) => {
  await openScenario(page, 'happy')
  await fast(page)
  await gotoStep(page, 10)
  await page.getByTestId('pick-PAL-1').click()
  await expect(page.getByTestId('pallet-info')).toContainText('Colis sur la palette (4)')
  await page.getByTestId('pick-VH-01').click()
  await expect(page.getByTestId('vehicle-info')).toContainText('Porteur 12 t')
  await page.getByRole('button', { name: /Commande · MLU-2026-000142/ }).click()
  await expect(page.getByTestId('record-info')).toContainText('Maison Lumière (MLU)')
})

test('aucune écriture : aucune requête autre que les fichiers de l’application', async ({ page }) => {
  const writes: string[] = []
  const external: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') writes.push(`${r.method()} ${r.url()}`)
    if (!r.url().startsWith('http://localhost:5191') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url())
  })
  await openScenario(page, 'happy')
  await fast(page)
  await page.getByTestId('ctl-play').click()
  await page.waitForTimeout(4000)
  for (const id of ['damaged', 'transfer', 'services']) await page.getByTestId(`scenario-${id}`).click()
  expect(writes).toEqual([])
  expect(external).toEqual([])
})

async function measure(page: import('@playwright/test').Page, quality: 'low' | 'medium') {
  await page.getByTestId('quality').selectOption(quality)
  await page.waitForFunction(() => (window.__simDebug?.frames() ?? 0) > 3, null, { timeout: 60_000 })
  await page.getByTestId('speed-2').click()
  const start = await page.evaluate(() => window.__simDebug!.frames())
  await page.getByTestId('ctl-play').click()
  await page.waitForTimeout(5000)
  await page.getByTestId('ctl-play').click()
  const fps = await page.evaluate(() => window.__simDebug!.fps())
  const frames = (await page.evaluate(() => window.__simDebug!.frames())) - start
  test.info().annotations.push({ type: `fps-${quality}`, description: fps.toFixed(1) })
  console.log(`Cadence en rendu logiciel (SwiftShader, sans GPU), niveau ${quality} : ${fps.toFixed(1)} img/s, ${frames} images`)
  return { fps, frames }
}

test('performance : le niveau Faible reste animé même sans carte graphique', async ({ page }) => {
  await openScenario(page, 'happy')
  const low = await measure(page, 'low')
  expect(low.frames).toBeGreaterThan(10)
  expect(low.fps).toBeGreaterThan(2.5)
  // Mesure indicative : le rendu logiciel ne représente pas une machine équipée d'un GPU.
  await measure(page, 'medium')
})

test('terminaux mobiles : application Dépôt, application Chauffeur, poste de bureau', async ({ page }) => {
  await openScenario(page, 'happy')
  await fast(page)
  await expect(page.getByTestId('mobile-idle')).toContainText('Donneur d’ordre')
  await gotoStep(page, 7)
  const phone = page.getByTestId('mobile-terminal')
  await expect(phone).toContainText('Tricolis Dépôt')
  await expect(phone).toContainText('Lucas Moreau')
  await expect(page.getByTestId('mobile-section')).toHaveText('Réceptions')
  await expect(page.getByTestId('mobile-counter')).toHaveText('3 / 3')
  await gotoStep(page, 14)
  await expect(phone).toContainText('Tricolis Chauffeur')
  await expect(page.getByTestId('mobile-section')).toHaveText('Chargement du camion')
  await gotoStep(page, 16)
  await expect(page.getByTestId('mobile-section')).toHaveText('Itinéraire')
  await gotoStep(page, 18)
  await expect(page.getByTestId('mobile-section')).toHaveText('Arrêt · preuve de livraison')
})

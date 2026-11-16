import { expect, test } from '@playwright/test'
import { fast, gotoStep, openScenario } from './helpers'

const location = (page: import('@playwright/test').Page) => page.getByTestId('inspector-location')

test('statuts et localisations suivent les étapes, y compris en arrière', async ({ page }) => {
  await openScenario(page, 'happy')
  await fast(page)
  await page.getByTestId('pick-PKG-001').click()

  await gotoStep(page, 12)
  await expect(page.getByTestId('package-info')).toContainText('Préparé pour la tournée')
  await expect(location(page)).toContainText('Zone de préparation')

  await gotoStep(page, 14)
  await expect(page.getByTestId('package-info')).toContainText('Chargé — départ non effectué')
  await expect(location(page)).toContainText('À bord VH-02')

  await gotoStep(page, 15)
  await expect(page.getByTestId('package-info')).toContainText('En livraison — départ effectué')

  // Retour arrière : l'état est reconstruit à l'identique.
  await gotoStep(page, 10)
  await expect(page.getByTestId('package-info')).toContainText('En stock (emplacement)')
  await expect(location(page)).toContainText('Emplacement A-01')
  await expect(page.getByTestId('package-info')).toContainText('A-01 (via PAL-7K2M9Q4D)')
})

test('un colis manquant n’est jamais présenté comme physiquement présent', async ({ page }) => {
  await openScenario(page, 'missing')
  await fast(page)
  await gotoStep(page, 2)
  await page.getByTestId('pick-PKG-031').click()
  await expect(location(page)).toHaveText('Hors site (non présent physiquement)')
  await expect(page.getByTestId('package-info')).toContainText('Absent physiquement')
  const box = await page.evaluate(() => window.__simDebug?.project('package:PKG-031'))
  expect(box?.visible ?? false).toBe(false)
})

test('l’inventaire validé ne modifie pas le stock', async ({ page }) => {
  await openScenario(page, 'inventory')
  await fast(page)
  await gotoStep(page, 4)
  await page.getByTestId('pick-PKG-042').click()
  await expect(page.getByTestId('package-info')).toContainText('En stock (emplacement)')
  await gotoStep(page, 5)
  await expect(page.getByTestId('package-info')).toContainText('Manquant — non présent physiquement')
})

test('transfert : la localisation passe du dépôt A au dépôt B', async ({ page }) => {
  await openScenario(page, 'transfer')
  await fast(page)
  await page.getByTestId('pick-PKG-020').click()
  await expect(location(page)).toContainText('Lyon-Est')
  await gotoStep(page, 7)
  await expect(location(page)).toContainText('Dépôt Tricolis Grenoble (DEP-GRE) · Emplacement B-01')
})

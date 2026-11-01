import { expect, test, type Page } from '@playwright/test'

import { prepareDriver, prepareOvernightBreak } from './driverTimesApi'
import { heading, mainNav, signIn, visit } from './support'

const pad = (value: number) => String(value).padStart(2, '0')
/** La valeur d'un champ `datetime-local`, à l'heure du poste. */
const localInput = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`

function yesterdayAt(hours: number, minutes = 0): Date {
  const at = new Date()
  at.setDate(at.getDate() - 1)
  at.setHours(hours, minutes, 0, 0)

  return at
}

async function pick(page: Page, scope: ReturnType<Page['getByRole']> | Page, label: RegExp, option: string) {
  await scope.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option }).click()
}

/**
 * Le parcours d'un responsable : retrouver une pause restée ouverte la nuit,
 * la corriger avec un motif, relire ce que l'audit en garde. La pause est déclarée
 * par l'API mobile, comme le ferait l'appareil (`driverTimesApi`).
 */
test.describe('temps des chauffeurs', () => {
  test('repère une pause ouverte la nuit, la corrige avec motif, et l’historique le garde', async ({ page }) => {
    const prepared = await prepareOvernightBreak(yesterdayAt(10))

    await signIn(page)
    await mainNav(page).getByRole('button', { name: 'Ressources' }).click()
    await mainNav(page).getByRole('link', { name: 'Temps des chauffeurs' }).click()

    await expect(heading(page, 'Temps des chauffeurs')).toBeVisible()
    await expect(page.getByText('Règle opérationnelle provisoire, paramétrable : elle ne vaut pas validation de conformité légale.')).toBeVisible()

    // Les filtres vivent dans l'URL : ils survivent au rechargement.
    await page.getByRole('checkbox', { name: 'Anomalies seulement' }).click()
    await pick(page, page, /^Chauffeur/, prepared.driverName)
    await expect(page).toHaveURL(/anomaly=1/)
    await page.reload()
    await expect(page.getByRole('checkbox', { name: 'Anomalies seulement' })).toBeChecked()

    const row = page.getByRole('row').filter({ hasText: prepared.driverName })
    await expect(row).toContainText('Ouverte la nuit')
    await expect(row).toContainText(prepared.providerName)

    await row.getByRole('button', { name: 'Consulter' }).click()
    const sheet = page.getByRole('dialog').first()
    await expect(sheet.getByText('Pause ouverte depuis un jour précédent : un responsable peut corriger l’heure.')).toBeVisible()
    await expect(sheet.getByText('Aucune correction : les heures sont celles déclarées.')).toBeVisible()

    await sheet.getByRole('button', { name: 'Corriger les heures' }).click()
    const dialog = page.getByRole('dialog', { name: /Corriger/ })

    // Sans motif, rien ne part.
    await dialog.getByLabel(/^Fin/).fill(localInput(yesterdayAt(10, 45)))
    await dialog.getByRole('button', { name: 'Enregistrer la correction' }).click()
    await expect(dialog.getByText('Précisez le motif de la correction.')).toBeVisible()

    await dialog.getByLabel(/^Motif/).fill('Fin de pause oubliée (parcours E2E)')
    await dialog.getByRole('button', { name: 'Enregistrer la correction' }).click()
    await expect(dialog).toBeHidden()

    await expect(sheet.getByText('Corrigée au back-office')).toBeVisible()
    await expect(sheet.getByText('Pause ouverte depuis un jour précédent : un responsable peut corriger l’heure.')).toBeHidden()
    await expect(sheet.getByRole('article').getByText('Fin de pause oubliée (parcours E2E)')).toBeVisible()
    await expect(sheet.getByRole('article').getByText('Fin officielle')).toBeVisible()
    await page.keyboard.press('Escape')

    // Relue, elle quitte les anomalies, mais reste dans les temps.
    await expect(page.getByText('Aucune activité sur cette période.')).toBeVisible()
    await page.getByRole('checkbox', { name: 'Anomalies seulement' }).click()
    await expect(row).toBeVisible()
    await expect(row).not.toContainText('Ouverte la nuit')
    await expect(row).toContainText('45 min')
  })

  test('ajoute une activité oubliée, motif obligatoire', async ({ page }) => {
    const prepared = await prepareDriver()
    await prepared.context.dispose()

    await signIn(page)
    await visit(page, '/driver-times')
    await page.getByRole('button', { name: 'Ajouter une activité' }).click()
    const dialog = page.getByRole('dialog', { name: /Ajouter/ })

    await pick(page, dialog, /^Chauffeur/, prepared.driverName)
    await pick(page, dialog, /^Type/, 'Pause')
    await dialog.getByLabel(/^Début/).fill(localInput(yesterdayAt(14)))
    await dialog.getByLabel(/^Fin/).fill(localInput(yesterdayAt(14, 30)))
    await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(dialog.getByText('Précisez le motif de la correction.')).toBeVisible()

    await dialog.getByLabel(/^Motif/).fill('Pause non déclarée (parcours E2E)')
    await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(dialog).toBeHidden()

    const row = page.getByRole('row').filter({ hasText: prepared.driverName })
    await expect(row).toContainText('30 min')
    await expect(row).toContainText('Back-office')
  })
})

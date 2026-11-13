import { expect, test, type Page } from '@playwright/test'

import { openAnomaly, preparePackages } from './packageAnomaliesApi'
import { heading, mainNav, signIn, visit } from './support'

function region(page: Page, name: string) {
  return page.getByRole('region', { name })
}

/**
 * Le parcours d'un responsable : signaler un colis, enquêter, décider. Le colis est transporté
 * sans stock tenu : la régularisation ne crée aucun mouvement, et l'écran le dit avant de décider.
 * L'autre colis est retrouvé. La chaîne avec stock et approbation est couverte par Pest.
 */
test.describe('colis en anomalie', () => {
  test('signale un colis, enquête, régularise ; l’autre colis est retrouvé', async ({ page }) => {
    const prepared = await preparePackages()
    const [lost, found] = prepared.barcodes
    await openAnomaly(prepared, 1, 'Introuvable à l’inventaire (parcours E2E)')

    await signIn(page)
    await mainNav(page).getByRole('button', { name: 'Exploitation' }).click()
    await mainNav(page).getByRole('link', { name: 'Colis en anomalie' }).click()

    await expect(heading(page, 'Colis en anomalie')).toBeVisible()
    await expect(page.getByText('Une anomalie ne sort jamais un colis du stock comptable : seule une régularisation approuvée crée un mouvement.')).toBeVisible()

    // Signaler : sans motif, rien ne part.
    await page.getByRole('button', { name: 'Signaler un colis' }).click()
    const opening = page.getByRole('dialog', { name: 'Signaler un colis' })
    await opening.getByRole('textbox', { name: 'Chercher le colis à signaler' }).fill(lost)
    await opening.getByRole('radio', { name: new RegExp(lost) }).check()
    await opening.getByRole('combobox', { name: /^Type d’anomalie/ }).click()
    await page.getByRole('option', { name: 'Introuvable' }).click()
    await opening.getByRole('button', { name: 'Ouvrir l’anomalie' }).click()
    await expect(opening.getByText('Précisez le motif.')).toBeVisible()
    await opening.getByLabel(/^Motif/).fill('Absent du rack à l’inventaire')
    await opening.getByRole('button', { name: 'Ouvrir l’anomalie' }).click()

    // La fiche sépare le stock disponible, l'anomalie et la régularisation.
    await expect(heading(page, `Colis ${lost}`)).toBeVisible()
    await expect(region(page, 'Stock disponible').getByText('Retenu par l’anomalie')).toBeVisible()
    await expect(region(page, 'Anomalie').getByText('Absent du rack à l’inventaire')).toBeVisible()
    await expect(region(page, 'Régularisation').getByText('Aucune demande de correction.')).toBeVisible()

    // Pas de décision sans enquête.
    await expect(page.getByRole('button', { name: 'Régulariser' })).toBeDisabled()
    await page.getByRole('button', { name: 'Ajouter une note' }).click()
    const noting = page.getByRole('dialog', { name: 'Ajouter une note' })
    await noting.getByLabel(/^Note/).fill('Recherches au quai, sans résultat')
    await noting.getByRole('button', { name: 'Enregistrer la note' }).click()
    await expect(noting).toBeHidden()
    await expect(region(page, 'Anomalie').getByText('En enquête')).toBeVisible()
    await expect(region(page, 'Enquête').getByText('Recherches au quai, sans résultat')).toBeVisible()

    // La décision dit d'abord ce qu'elle fera au stock : ici, rien.
    await page.getByRole('button', { name: 'Régulariser' }).click()
    const deciding = page.getByRole('dialog', { name: 'Régulariser cette anomalie' })
    await expect(deciding.getByText('Aucun stock à corriger pour ce colis : aucun mouvement ne sera créé.', { exact: false })).toBeVisible()
    await deciding.getByLabel(/^Motif/).fill('Colis perdu : décision du responsable')
    await deciding.getByRole('button', { name: 'Confirmer la régularisation' }).click()
    await expect(deciding).toBeHidden()

    await expect(region(page, 'Anomalie').getByText('Régularisé', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ajouter une note' })).toBeHidden()
    await expect(region(page, 'Historique').getByText('Anomalie ouverte')).toBeVisible()
    await expect(region(page, 'Historique').getByRole('article').filter({ hasText: 'Colis perdu : décision du responsable' })).toBeVisible()
    // Résolue, mais toujours retenue : régularisé, le colis reste hors du stock opérationnel.
    await expect(region(page, 'Stock disponible').getByText('Retenu par l’anomalie')).toBeVisible()

    // Sans ligne de retour, seul le responsable peut dire qu'il est revenu ; « retrouvé » lève la retenue.
    await page.getByRole('button', { name: 'Signaler sa réapparition' }).click()
    const reappearing = page.getByRole('dialog', { name: 'Le colis régularisé est revenu' })
    await reappearing.getByLabel(/^Motif/).fill('Retrouvé au fond du rack')
    await reappearing.getByRole('button', { name: 'Ouvrir l’anomalie « réapparu »' }).click()
    await expect(region(page, 'Anomalie').getByText('Réapparu après régularisation')).toBeVisible()
    await page.getByRole('button', { name: 'Confirmer retrouvé' }).click()
    const back = page.getByRole('dialog', { name: 'Confirmer que le colis est retrouvé' })
    await back.getByLabel(/^Motif/).fill('Contrôlé : conforme')
    await back.getByRole('button', { name: 'Confirmer' }).click()
    await expect(back).toBeHidden()
    await expect(region(page, 'Stock disponible').getByText('Retenu par l’anomalie')).toBeHidden()

    // Recherche et filtres vivent dans l'URL : ils survivent au rechargement.
    await visit(page, '/package-anomalies')
    await page.getByRole('textbox', { name: 'Rechercher un colis' }).fill(found)
    await expect(page).toHaveURL(new RegExp(`search=${found}`))
    await page.reload()
    const row = page.getByRole('row').filter({ hasText: found })
    // Après un rechargement, `artisan serve` (un seul processus sous Windows) sert à la file les six appels
    // d'amorçage de la page (≈ 0,8 s de démarrage Laravel chacun) : la liste arrive vers 10 s, d'où ce délai.
    await expect(row).toContainText('Ouverte', { timeout: 30_000 })
    await expect(page.getByRole('row').filter({ hasText: lost })).toHaveCount(0)

    // L'autre colis : retrouvé.
    await row.getByRole('link', { name: 'Consulter' }).click()
    await page.getByRole('button', { name: 'Confirmer retrouvé' }).click()
    const finding = page.getByRole('dialog', { name: 'Confirmer que le colis est retrouvé' })
    await finding.getByLabel(/^Motif/).fill('Retrouvé derrière le rack')
    await finding.getByRole('button', { name: 'Confirmer' }).click()
    await expect(finding).toBeHidden()

    await expect(region(page, 'Anomalie').getByText('Retrouvé', { exact: true })).toBeVisible()
    await expect(region(page, 'Stock disponible').getByText('Retenu par l’anomalie')).toBeHidden()

    await prepared.context.dispose()
  })
})

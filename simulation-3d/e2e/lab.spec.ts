/** Captures du labo d'assets (contrôle visuel de la normalisation). */
import { test } from '@playwright/test'

const VIEWS = (process.env.LAB_VIEWS ?? 'truck,van,forklift,jack|pallet,boxes,shelfTall,shelves,barrier,cone,conveyor,desk|screen,keyboard,chair,printer|house,streetLight,tree,bush,hedge,metalFence,fence|characters').split('|')

for (const v of VIEWS) {
  test(`labo ${v}`, async ({ page }) => {
    await page.goto(`/#/lab/${v}`)
    await page.waitForTimeout(9000)
    await page.screenshot({ path: `test-results/lab-${v.split(',')[0]}.png` })
  })
}

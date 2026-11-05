import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { activeTab, tabGesture, tabsFor } from '../tabs'

const keys = (tabs: { key: string }[]) => tabs.map((tab) => tab.key)

describe('onglets', () => {
  it('chauffeur : Accueil, Mes tournées, Scanner au centre, Activité, Profil', () => {
    const tabs = tabsFor('driver', [])

    expect(tabs.map((tab) => tab.label)).toEqual(['Accueil', 'Mes tournées', 'Scanner', 'Activité', 'Profil'])
    expect(tabs[2].emphasized).toBe(true)
  })

  it('dépôt : réceptions et stock suivent `receptions.view`, la préparation `tours.prepare`', () => {
    expect(keys(tabsFor('depot', []))).toEqual(['home', 'scan'])
    expect(keys(tabsFor('depot', ['receptions.view']))).toEqual(['home', 'receptions', 'scan', 'stock'])
    expect(keys(tabsFor('depot', ['tours.prepare']))).toEqual(['home', 'scan', 'preparation'])
    expect(keys(tabsFor('depot', ['receptions.view', 'tours.prepare']))).toEqual(['home', 'receptions', 'scan', 'preparation', 'stock'])
    expect(keys(tabsFor('depot', ['receptions.view', 'tours.receive_returns']))).toEqual(['home', 'receptions', 'scan', 'stock'])
  })

  it('les chemins des onglets existent comme routes, et les chemins existants n’ont pas changé', () => {
    const routes = join(__dirname, '..', '..', 'app')
    const file = (href: string) => [`${href}/index.tsx`, `${href}.tsx`].some((path) => {
      try {
        return readFileSync(join(routes, path), 'utf8').length > 0
      } catch {
        return false
      }
    })

    for (const tab of [...tabsFor('driver', []), ...tabsFor('depot', ['receptions.view', 'tours.prepare'])]) expect([tab.href, file(tab.href)]).toEqual([tab.href, true])
    expect(tabsFor('depot', ['receptions.view', 'tours.prepare']).map((tab) => tab.href)).toEqual(['/depot', '/depot/receptions', '/depot/scan', '/depot/tours', '/depot/packages'])
    expect(tabsFor('driver', []).map((tab) => tab.href)).toEqual(['/driver', '/driver/tours', '/driver/scan', '/driver/activity', '/driver/profile'])
  })
})

describe('écran courant', () => {
  const tabs = tabsFor('driver', [])

  it('la barre se montre sur les écrans racines', () => {
    expect(activeTab('/driver', tabs)?.key).toBe('home')
    expect(activeTab('/driver/tours', tabs)?.key).toBe('tours')
  })

  it('et jamais sur un écran enfant', () => {
    for (const path of ['/driver/tours/T1', '/driver/stop/S1', '/driver/stops/T1', '/driver/truck/T1', '/driver/day', '/sync', '/issues']) expect(activeTab(path, tabs)).toBeNull()
  })
})

describe('passage d’un onglet à l’autre', () => {
  const [home, tours, scan, activity] = tabsFor('driver', [])

  it('toucher l’onglet courant ne fait rien', () => {
    expect(tabGesture(tours, tours)).toBe('none')
  })

  it('depuis l’accueil on empile : Retour y ramène', () => {
    expect(tabGesture(home, tours)).toBe('push')
  })

  it('vers le scanner on empile : on revient là où on était', () => {
    expect(tabGesture(tours, scan)).toBe('push')
  })

  it('entre onglets et vers l’accueil, on revient à celui déjà ouvert', () => {
    expect(tabGesture(tours, activity)).toBe('dismissTo')
    expect(tabGesture(scan, tours)).toBe('dismissTo')
    expect(tabGesture(activity, home)).toBe('dismissTo')
  })
})

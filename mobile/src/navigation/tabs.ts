import type { Space } from '@/auth/types'
import { depotAccess } from '@/depot/access'
import { fr } from '@/i18n/fr'
import type { IconName } from '@/ui/Icon'

export interface Tab {
  key: string
  label: string
  icon: IconName
  /** Le chemin de l'écran racine de l'onglet. */
  href: string
  emphasized?: boolean
}

const { tabs: labels } = fr.nav

const SCANNER = { key: 'scan', label: labels.scan, icon: 'scan', emphasized: true } as const

/** Les onglets d'un espace. Ce qui n'est ouvert qu'à une permission reste soumis à la même que sur l'accueil. */
export function tabsFor(space: Space, permissions: readonly string[]): Tab[] {
  if (space === 'driver') {
    return [
      { key: 'home', label: labels.home, icon: 'home', href: '/driver' },
      { key: 'tours', label: labels.tours, icon: 'truck', href: '/driver/tours' },
      { ...SCANNER, href: '/driver/scan' },
      { key: 'activity', label: labels.activity, icon: 'clock', href: '/driver/activity' },
      { key: 'profile', label: labels.profile, icon: 'user', href: '/driver/profile' },
    ]
  }

  // Sans `receptions.view`, le flux ne sert ni réception ni colis : ces onglets ne montreraient qu'un vide trompeur.
  const access = depotAccess(permissions)
  return [
    { key: 'home', label: labels.home, icon: 'home', href: '/depot' },
    ...(access.receptions ? [{ key: 'receptions', label: labels.receptions, icon: 'inbox', href: '/depot/receptions' } as const] : []),
    { ...SCANNER, href: '/depot/scan' },
    ...(access.prepare ? [{ key: 'preparation', label: labels.preparation, icon: 'clipboard', href: '/depot/tours' } as const] : []),
    ...(access.stock ? [{ key: 'stock', label: labels.stock, icon: 'boxes', href: '/depot/packages' } as const] : []),
  ]
}

/** L'onglet de l'écran courant, ou `null` hors des écrans racines : la barre n'y a pas sa place. */
export function activeTab(pathname: string, tabs: readonly Tab[]): Tab | null {
  return tabs.find((tab) => tab.href === pathname) ?? null
}

export type TabGesture = 'none' | 'push' | 'dismissTo'

/**
 * Comment passer d'un onglet à l'autre sans changer de navigateur : l'accueil reste au fond de la
 * pile et Retour y ramène toujours. Depuis l'accueil, et vers le scanner (un geste d'un instant,
 * dont on revient là où on était), on empile. Sinon `dismissTo` : l'onglet déjà ouvert revient avec
 * son état, un onglet absent prend la place du courant, et la pile ne grandit pas sans fin.
 */
export function tabGesture(current: Tab, target: Tab): TabGesture {
  if (current.key === target.key) return 'none'
  if (current.key === 'home' || target.emphasized) return 'push'
  return 'dismissTo'
}

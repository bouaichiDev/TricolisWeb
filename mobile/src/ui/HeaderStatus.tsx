import { createContext, type ReactNode, useContext } from 'react'

const HeaderStatusContext = createContext<ReactNode>(null)

/** Ce que tous les en-têtes d'un espace affichent en haut à droite. Hors d'un espace, rien. */
export const HeaderStatusProvider = HeaderStatusContext.Provider

export function HeaderStatus() {
  return <>{useContext(HeaderStatusContext)}</>
}
